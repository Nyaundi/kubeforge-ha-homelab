#!/usr/bin/env python3
"""Stop three mistakes before an AI agent makes them (Claude Code PreToolUse hook).

1. kubectl or helm without the homelab kubeconfig. The default context is a different cluster.
2. A push to main of this repository.
3. Printing the files in ~/.config/kubeforge.

It reads the command as text. It is a seatbelt, not a security boundary: it does not look inside
scripts, and someone who wants to get around it can. Tests: python3 .claude/hooks/test_guard.py

Exit 0 lets the normal permission rules decide. Exit 2 blocks, and stderr tells the agent why.
"""
import json
import os
import re
import subprocess
import sys

HOME = os.path.expanduser("~")
SECRETS = os.path.join(HOME, ".config", "kubeforge")
REPO = "kubeforge-ha-homelab"

KUBE = "{0} without the homelab kubeconfig. The default context is a different cluster. " \
       "Start the command with: export KUBECONFIG=~/.kube/kubeforge.yaml"
PUSH = "This pushes to main. Push a branch and open a pull request."
SECRET = "This would print a file from ~/.config/kubeforge into the chat. Pass the file to the program that " \
         "needs it instead (--env-file, source, a pipe), or count matches with grep -c."

# Programs that run another program, and their options that take a value.
WRAPPERS = {
    "sudo": "ugpC", "env": "uCS", "command": "", "builtin": "", "exec": "a", "nohup": "", "time": "",
    "timeout": "sk", "gtimeout": "sk", "xargs": "InPLsEd", "watch": "n", "nice": "n", "caffeinate": "t",
}
KEYWORDS = {"if", "then", "else", "elif", "do", "while", "until", "!", "{", "}", "fi", "done"}
SHELLS = {"bash", "sh", "zsh", "dash"}
READERS = {"cat", "bat", "less", "more", "head", "tail", "nl", "tac", "strings", "xxd", "od", "hexdump", "base64",
           "grep", "egrep", "rg", "sed", "awk", "cut", "sort", "uniq", "jq", "yq", "diff", "column", "fold", "rev"}
ASSIGN = re.compile(r"^([A-Za-z_]\w*)=(.*)$", re.S)


class Blocked(Exception):
    pass


class State:
    """What a shell would remember between commands on the same line."""

    def __init__(self, cwd, kubeconfig):
        self.cwd, self.kubeconfig, self.branch = cwd, kubeconfig, None

    def copy(self):
        other = State(self.cwd, self.kubeconfig)
        other.branch = self.branch
        return other


def is_safe_kubeconfig(path):
    """The homelab, or a throwaway kind cluster."""
    return re.fullmatch(r"kubeforge\.yaml|kind[\w.-]*\.yaml", os.path.basename(path or "")) is not None


def resolve(path, cwd):
    path = re.sub(r"^(~|\$HOME|\$\{HOME\})(?=/|$)", lambda _: HOME, path)
    return os.path.normpath(os.path.join(cwd, path))


def is_secret(path, cwd):
    full = resolve(path, cwd)
    return full == SECRETS or full.startswith(SECRETS + os.sep)


# --- Reading the command -------------------------------------------------------------------------

def closing(text, i):
    """Index of the ) that closes a $( whose body starts at i."""
    depth, quote = 1, None
    while i < len(text):
        c = text[i]
        if c == "\\" and quote != "'":
            i += 2
            continue
        if quote:
            quote = None if c == quote else quote
        elif c in "'\"":
            quote = c
        elif c == "(":
            depth += 1
        elif c == ")":
            depth -= 1
            if depth == 0:
                return i
        i += 1
    return len(text)


def split_heredocs(text):
    """Return the text without heredoc bodies, plus the bodies that are fed to a shell."""
    kept, scripts, lines, i = [], [], text.split("\n"), 0
    while i < len(lines):
        line = lines[i]
        kept.append(line)
        i += 1
        for dash, word in re.findall(r"(?<!<)<<(-?)\s*[\"'\\]?([A-Za-z_]\w*)", line):
            body = []
            while i < len(lines) and (lines[i].lstrip("\t") if dash else lines[i]) != word:
                body.append(lines[i])
                i += 1
            i += 1
            if re.search(r"(^|[\s;|&/])(ba|z|da)?sh\b[^;|&]*<<", line):
                scripts.append("\n".join(body))
    return "\n".join(kept), scripts


def commands(text):
    """Yield (words, substitutions) for each simple command. Quoted text stays inside its word."""
    words, subs, word, i = [], [], None, 0
    while i < len(text):
        c = text[i]
        if c == "\\":
            if text[i + 1:i + 2] != "\n":
                word = (word or "") + text[i + 1:i + 2]
            i += 2
        elif c == "'":
            end = text.find("'", i + 1)
            end = len(text) if end < 0 else end
            word = (word or "") + text[i + 1:end]
            i = end + 1
        elif c == '"':
            word, i = word or "", i + 1
            while i < len(text) and text[i] != '"':
                if text[i] == "\\":
                    word += text[i + 1:i + 2]
                    i += 2
                elif text.startswith("$(", i):
                    end = closing(text, i + 2)
                    subs.append(text[i + 2:end])
                    i = end + 1
                elif text[i] == "`":
                    end = text.find("`", i + 1)
                    end = len(text) if end < 0 else end
                    subs.append(text[i + 1:end])
                    i = end + 1
                else:
                    word += text[i]
                    i += 1
            i += 1
        elif text.startswith(("$(", "<(", ">("), i):
            end = closing(text, i + 2)
            subs.append(text[i + 2:end])
            word, i = word or "", end + 1
        elif c == "`":
            end = text.find("`", i + 1)
            end = len(text) if end < 0 else end
            subs.append(text[i + 1:end])
            word, i = word or "", end + 1
        elif c == "#" and word is None:
            end = text.find("\n", i)
            i = len(text) if end < 0 else end
        elif c in ";|\n()" or (c == "&" and text[i - 1:i] != ">" and text[i + 1:i + 2] != ">"):
            if word is not None:
                words.append(word)
            if words or subs:
                yield words, subs
            words, subs, word, i = [], [], None, i + 1
        elif c in " \t<>":
            if word is not None:
                words.append(word)
            word, i = None, i + 1
        else:
            word, i = (word or "") + c, i + 1
    if word is not None:
        words.append(word)
    if words or subs:
        yield words, subs


# --- The three rules -----------------------------------------------------------------------------

def check_kube(prog, args, kubeconfig):
    for i, arg in enumerate(args):
        if arg == "--kubeconfig" and i + 1 < len(args):
            kubeconfig = args[i + 1]
        elif arg.startswith("--kubeconfig="):
            kubeconfig = arg.split("=", 1)[1]
    if is_safe_kubeconfig(kubeconfig):
        return
    verbs = [a for a in args if not a.startswith("-")]
    verb = verbs[0] if verbs else ""
    if prog == "kubectl":  # these never contact a cluster
        offline = verb in ("", "kustomize", "completion", "help") or (verb == "version" and "--client" in args)
        offline = offline or verb == "config" and verbs[1:2] and verbs[1] in ("view", "current-context", "get-contexts")
        # With -f or -k, even --dry-run=client asks the cluster which types it knows.
        offline = offline or verb == "create" and "--dry-run=client" in args and not {"-f", "-k", "--filename"} & set(args)
    else:
        offline = verb in ("", "template", "lint", "version", "repo", "search", "pull", "show", "package",
                           "dependency", "completion", "help") and "--validate" not in args
    if not offline:
        raise Blocked(KUBE.format(prog))


def git(cwd, *args):
    try:
        out = subprocess.run(["git", "-C", cwd, *args], capture_output=True, text=True, timeout=3)
        return out.stdout.strip() if out.returncode == 0 else ""
    except (OSError, subprocess.SubprocessError):
        return ""


def check_git(args, state):
    cwd, i = state.cwd, 0
    while i < len(args) and args[i].startswith("-"):
        if args[i] == "-C" and i + 1 < len(args):
            cwd = resolve(args[i + 1], cwd)
        i += 2 if args[i] in ("-C", "-c", "--git-dir", "--work-tree") else 1
    verb, rest = (args[i], args[i + 1:]) if i < len(args) else ("", [])
    names = [a for a in rest if not a.startswith("-")]
    if verb in ("switch", "checkout") and names and "--" not in rest:
        state.branch = names[0]
    if verb != "push":
        return
    plain, skip = [], False
    for arg in rest:
        if skip:
            skip = False
        elif arg in ("-o", "--push-option", "--receive-pack", "--exec"):
            skip = True
        elif not arg.startswith("-"):
            plain.append(arg)
    remote, refs = (plain[0] if plain else "origin"), plain[1:]
    url = remote if "/" in remote else git(cwd, "remote", "get-url", remote)
    if url and REPO not in url:
        return  # another project has its own rules
    if "--all" in rest or "--mirror" in rest or "--branches" in rest:
        raise Blocked(PUSH)
    current = state.branch or git(cwd, "branch", "--show-current")
    for ref in refs or ["HEAD"]:
        target = ref.lstrip("+").split(":")[-1]
        target = current if target in ("HEAD", "@") else target
        if re.sub(r"^refs/heads/", "", target) == "main":
            raise Blocked(PUSH)


def check_secret(prog, args, cwd, captured):
    if captured or prog not in READERS or not any(is_secret(a, cwd) for a in args):
        return
    quiet = re.compile(r"^(-[a-zA-Z]*[cqlL][a-zA-Z]*|--count|--quiet|--files-with-matches)$")
    if prog in ("grep", "egrep", "rg") and any(quiet.match(a) for a in args):
        return
    raise Blocked(SECRET)


def check_simple(words, state, captured):
    kubeconfig = state.kubeconfig
    while words:
        assign = ASSIGN.match(words[0])
        if words[0] in KEYWORDS:
            words = words[1:]
        elif assign:
            if assign[1] == "KUBECONFIG":
                kubeconfig = assign[2]
                if len(words) == 1:
                    state.kubeconfig = kubeconfig
            words = words[1:]
        else:
            break
    if not words:
        return
    prog, args = os.path.basename(words[0]), words[1:]

    if prog in WRAPPERS:
        i = 0
        while i < len(args):
            arg, assign = args[i], ASSIGN.match(args[i])
            if arg.startswith("-"):
                i += 2 if len(arg) == 2 and arg[1] in WRAPPERS[prog] else 1
            elif assign:
                if assign[1] == "KUBECONFIG":
                    kubeconfig = assign[2]
                i += 1
            elif re.match(r"^[\d.]+[smhd]?$", arg):
                i += 1
            else:
                break
        inner = state.copy()
        inner.kubeconfig = kubeconfig
        check_simple(args[i:], inner, captured)
    elif prog in SHELLS or prog == "eval":
        inner = state.copy()
        inner.kubeconfig = kubeconfig
        if prog == "eval":
            check_text(" ".join(args), inner, captured)
        for i, arg in enumerate(args):
            if prog != "eval" and re.match(r"^-[a-z]*c$", arg) and i + 1 < len(args):
                check_text(args[i + 1], inner, captured)
                break
    elif prog in ("export", "declare", "typeset"):
        for arg in args:
            if arg.startswith("KUBECONFIG="):
                state.kubeconfig = arg.split("=", 1)[1]
    elif prog == "unset" and "KUBECONFIG" in args:
        state.kubeconfig = ""
    elif prog == "cd":
        state.cwd = resolve(args[0], state.cwd) if args else HOME
    elif prog == "find":
        for i, arg in enumerate(args):
            if arg in ("-exec", "-execdir", "-ok"):
                check_simple(args[i + 1:], state.copy(), captured)
    elif prog in ("kubectl", "helm"):
        check_kube(prog, args, kubeconfig)
    elif prog == "git":
        check_git(args, state)
    else:
        check_secret(prog, args, state.cwd, captured)


def check_text(text, state, captured=False):
    text, scripts = split_heredocs(text)
    for words, subs in commands(text):
        # Output of $(...) goes to a variable or an argument. It is only printed if echo prints it.
        printed = bool(words) and os.path.basename(words[0]) in ("echo", "printf")
        for sub in subs:
            check_text(sub, state.copy(), captured or not printed)
        check_simple(words, state, captured)
    for script in scripts:
        check_text(script, state.copy(), captured)


def main():
    try:
        event = json.load(sys.stdin)
        tool, data = event.get("tool_name", ""), event.get("tool_input") or {}
        cwd = event.get("cwd") or os.getcwd()
        if tool == "Bash":
            check_text(data.get("command", ""), State(cwd, os.environ.get("KUBECONFIG", "")))
        elif tool == "Read" and is_secret(data.get("file_path", ""), cwd):
            raise Blocked(SECRET)
        elif tool == "Grep" and is_secret(data.get("path") or cwd, cwd) and data.get("output_mode") == "content":
            raise Blocked(SECRET)
    except Blocked as why:
        print(f"Blocked by .claude/hooks/guard.py: {why}", file=sys.stderr)
        return 2
    except Exception as error:  # a broken guard must not look like a pass
        print(f"Blocked: .claude/hooks/guard.py failed ({type(error).__name__}: {error}). Fix the hook.", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
