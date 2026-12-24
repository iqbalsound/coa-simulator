# Step by step: GitHub over SSH, releases (DEB, RPM, Windows EXE) and the online page

Written for Kubuntu (Debian/Ubuntu behave the same). The examples use the GitHub user **iqbalsound** and the repository
**coa-simulator** - replace them if yours differ. The folder you push is already the *student-safe* copy: it contains no
model solutions, so the repository can be **public** (GitHub Pages is free only for public repositories).

What you get at the end:

| Result | Address |
|---|---|
| Source code | `https://github.com/iqbalsound/coa-simulator` |
| Installers (DEB, RPM, Windows EXE) | `https://github.com/iqbalsound/coa-simulator/releases` |
| The simulator running in a browser | `https://iqbalsound.github.io/coa-simulator/` |

---------------------------------------------------------------------------------------------------
## Part 1 - One-time setup on your computer

### 1. Install git and tell it who you are
```bash
sudo apt update && sudo apt install -y git
git config --global user.name  "Iqbal Uddin Khan"
git config --global user.email "YOUR_GITHUB_EMAIL"        # an e-mail address verified in your GitHub account
git config --global init.defaultBranch main
```
(To keep the address private: GitHub -> Settings -> Emails -> *Keep my email addresses private*, and use the
`ID+USERNAME@users.noreply.github.com` address shown there.)

### 2. Create an SSH key
```bash
ssh-keygen -t ed25519 -C "iqbalsound github" -f ~/.ssh/id_ed25519_github     # choose a passphrase
eval "$(ssh-agent -s)"
ssh-add ~/.ssh/id_ed25519_github
```

### 3. Tell SSH to use that key for GitHub
```bash
nano ~/.ssh/config
```
Paste, save (Ctrl+O, Enter, Ctrl+X), then `chmod 600 ~/.ssh/config`:
```
Host github.com
    HostName github.com
    User git
    IdentityFile ~/.ssh/id_ed25519_github
    IdentitiesOnly yes
```
If your network blocks port 22 use `HostName ssh.github.com` and add the line `Port 443`.

### 4. Add the PUBLIC key to GitHub
```bash
cat ~/.ssh/id_ed25519_github.pub          # copy the whole line, it starts with ssh-ed25519
```
GitHub -> your avatar -> **Settings** -> **SSH and GPG keys** -> **New SSH key** -> Title *Kubuntu laptop*, Key type
*Authentication Key*, paste -> **Add SSH key**. (Never share the file without `.pub`.)

### 5. Test
```bash
ssh -T git@github.com
```
First time: check that the fingerprint is `SHA256:+DiY3wvvV6TuJJhbpZisF/zLDA0zPMSvHdkr4UvCOqU` (GitHub's published ED25519
fingerprint), type `yes`. Success: `Hi iqbalsound! You've successfully authenticated, but GitHub does not provide shell access.`

---------------------------------------------------------------------------------------------------
## Part 2 - Create the repository and push

### 6. Create an empty repository
GitHub -> **+** (top right) -> **New repository** -> name `coa-simulator` -> **Public** -> do **not** tick *Add a README*,
*.gitignore* or *license* (the project has them) -> **Create repository**.

### 7. Push the folder
```bash
unzip coa-simulator-github.zip
cd coa-simulator
./tools/publish.sh git@github.com:iqbalsound/coa-simulator.git
```
`publish.sh` checks your SSH connection, runs `git init`, commits, adds the remote and pushes. The same thing by hand:
```bash
git init -b main
git add .
git commit -m "COA Simulator 0.0.1"
git remote add origin git@github.com:iqbalsound/coa-simulator.git
git push -u origin main
```
The address starts with `git@github.com:`, so the push uses SSH and never asks for a password.
(Already cloned with https? `git remote set-url origin git@github.com:iqbalsound/coa-simulator.git`.)

### 8. Two settings (once)
1. **Settings -> Actions -> General -> Workflow permissions -> Read and write permissions -> Save**
   (the Release workflow attaches the installers to a release).
2. **Settings -> Pages -> Build and deployment -> Source: GitHub Actions**
   (the Pages workflow publishes the online simulator).

### 9. Watch the workflows
Repository -> **Actions**. After the push two workflows run:

* **CI** - Go tests, JavaScript tests, builds the DEB, RPM and Windows installer, installs the DEB, the RPM (in a Fedora
  container) and the Windows installer and checks that the program answers.
* **Pages** - runs the JavaScript tests, builds the site and publishes it. When it is green the page is live at
  `https://iqbalsound.github.io/coa-simulator/` (the address is also shown on the workflow run).

---------------------------------------------------------------------------------------------------
## Part 3 - Make a release (DEB + RPM + Windows EXE)

1. Put the new version number in the file `VERSION` (for example `0.0.2`).
2. Add a section to `CHANGELOG.md` with exactly this heading format - the bullets become the release notes:
   ```
   ## [0.0.2] - 2027-01-15
   - what is new
   ```
3. Commit and push:
   ```bash
   git add -A && git commit -m "Release 0.0.2" && git push
   ```
4. Tag it - the tag is `v` plus the number in `VERSION`:
   ```bash
   git tag v0.0.2
   git push origin v0.0.2
   ```
5. **Actions -> Release** builds everything (3-5 minutes). Then open **Releases** (right side of the repository page): the
   release `v0.0.2` contains
   * `coa-simulator_0.0.2_amd64.deb` - Debian, Ubuntu, Kubuntu
   * `coa-simulator-0.0.2-1.x86_64.rpm` - Fedora, Rocky, RHEL
   * `COA-Simulator-0.0.2-setup.exe` - Windows 10/11 64-bit installer
   * `SHA256SUMS` and `README.txt`

For the very first release use `VERSION` = `0.0.1` and tag `v0.0.1`.
Tag typed wrongly? `git tag -d v0.0.2 && git push origin :refs/tags/v0.0.2`, fix, tag again.
A tag such as `v0.1.0-rc1` makes a *pre-release*.

### Dependencies
* **Users need nothing.** The simulator is one self-contained program (statically linked Go; the web interface and all
  engines are inside). DEB and RPM declare no dependencies, the Windows installer is self-contained. A browser (Chrome, Edge,
  Firefox) only displays the window.
* **The build needs** Go, Node.js, Python 3 with Pillow, `fakeroot`, `rpm`, `nsis`, `zip`. The workflows install all of
  them on GitHub's `ubuntu-latest` runner - you install nothing. On your own PC:
  `sudo apt install golang-go nodejs python3-pil fakeroot rpm nsis zip && ./build.sh` (files appear in `dist/`).

### Installing what a release gives you
```bash
sudo apt install ./coa-simulator_0.0.2_amd64.deb         # Kubuntu / Ubuntu / Debian
sudo dnf install ./coa-simulator-0.0.2-1.x86_64.rpm      # Fedora / Rocky
```
Windows: double-click the `-setup.exe`. It is not code-signed, so SmartScreen may show *unknown publisher*:
**More info -> Run anyway**.

---------------------------------------------------------------------------------------------------
## Part 4 - The online page (GitHub Pages)

* The page is the same simulator: every engine runs in the visitor's browser.
* Student work is stored **in that browser** (localStorage). *Settings -> Export my work* / *Import* moves it between
  computers; *Report* opens a printable page - choose **Save as PDF**.
* It is redeployed automatically on every push to `main` (workflow **Pages**). Run it by hand: Actions -> Pages -> *Run workflow*.
* Test the page locally before pushing: `tools/make_site.sh site && python3 -m http.server -d site 8000` and open
  `http://127.0.0.1:8000`.
* A custom domain: Settings -> Pages -> *Custom domain*.

---------------------------------------------------------------------------------------------------
## Part 5 - Everyday work
```bash
git status                  # what changed
git add -A
git commit -m "Describe the change"
git push                    # CI and Pages run automatically
git pull                    # get changes made elsewhere
```

## Troubleshooting
| Message | Fix |
|---|---|
| `Permission denied (publickey)` | `ssh-add -l` must list your key (else `ssh-add ~/.ssh/id_ed25519_github`); the `.pub` text must be under GitHub Settings -> SSH keys; run `ssh -vT git@github.com` |
| `Host key verification failed` | `ssh-keygen -R github.com`, then `ssh -T git@github.com` and accept GitHub's fingerprint |
| `Repository not found` | wrong user/repository in `git remote -v`, or the key belongs to another account |
| `rejected ... fetch first` | `git pull --rebase` then `git push` |
| Push over port 22 hangs | use the port 443 variant of `~/.ssh/config` (step 3) |
| Release workflow: *tag ... does not match VERSION* | `VERSION` and the tag must be the same number |
| Release workflow: `Resource not accessible by integration` (403) | step 8.1: Read and write permissions |
| Pages workflow: *Get Pages site failed* / *Not Found* | step 8.2: Settings -> Pages -> Source: GitHub Actions; the repository must be public on the free plan |
| Page is blank | open the browser console (F12); hard-reload with Ctrl+F5; check the Pages workflow is green |
| Windows warns about the installer | unsigned installer: More info -> Run anyway |

## Keeping model solutions private (instructors)
The instructor edition (a **Solution** tab with the model solutions) is built from the *full* project, never from this public
folder: keep the full project in a **private** repository, publish only `make student-tree` output, and build the instructor
files with `INSTRUCTOR=1 ./build.sh` (written to `dist-instructor/`, never uploaded by the workflows).
