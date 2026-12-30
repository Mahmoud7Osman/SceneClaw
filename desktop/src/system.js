// What this computer can do: the graphics card, and what is missing when Docker is not ready (with the steps that fix it).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { call } from './docker.js';

const GB = 2 ** 30;
export const MIN_DRIVER = 580; // the CUDA libraries in the GPU image need it (docs/dockersetup.md)

// ---- the graphics card ----
export const parseSmi = (t) => String(t || '').trim().split(/\r?\n/).map((l) => l.split(',').map((x) => x.trim())).filter((x) => x.length >= 3 && /^\d+(\.\d+)+$/.test(x[1])).map(([name, driver, mem]) => ({ name, driver, memoryGb: Math.round(parseFloat(mem) / 1024) }))[0] || null;
async function smi(platform, env) {
  const files = platform === 'win32' ? [path.join(env.SystemRoot || 'C:\\Windows', 'System32\\nvidia-smi.exe'), path.join(env.ProgramFiles || 'C:\\Program Files', 'NVIDIA Corporation\\NVSMI\\nvidia-smi.exe')] : ['/usr/bin/nvidia-smi', '/usr/local/bin/nvidia-smi', '/run/current-system/sw/bin/nvidia-smi'];
  for (const f of files) if (fs.existsSync(f)) { const r = await call(f, ['--query-gpu=name,driver_version,memory.total', '--format=csv,noheader,nounits'], { timeout: 15000 }); const g = r.ok && parseSmi(r.out); if (g) return g; }
  return null;
}
const pciHasNvidia = () => { try { return fs.readdirSync('/sys/bus/pci/devices').some((d) => { const r = (f) => { try { return fs.readFileSync(`/sys/bus/pci/devices/${d}/${f}`, 'utf8').trim(); } catch { return ''; } }; return r('vendor') === '0x10de' && r('class').startsWith('0x03'); }); } catch { return false; } };

// found: { card: the nvidia-smi answer or null, present: an NVIDIA card is built in, docker: docker.check().info }. Pure, for the tests
export function judgeGpu({ platform, card, present, docker }) {
  if (platform === 'darwin') return { state: 'none', text: 'Docker cannot use the graphics card of a Mac.' };
  if (!card && !present) return { state: 'none', text: 'No NVIDIA graphics card was found. AMD and Intel cards cannot be used yet.' };
  if (!card) return { state: 'no-driver', text: 'You have an NVIDIA graphics card, but its driver is missing or not working.', link: ['Get the driver', 'https://www.nvidia.com/en-us/drivers/'] };
  if (parseFloat(card.driver) < MIN_DRIVER) return { state: 'old-driver', card, text: `Your ${card.name} has driver ${card.driver}. SceneClaw needs ${MIN_DRIVER} or newer.`, link: ['Update the driver', 'https://www.nvidia.com/en-us/drivers/'] };
  if (platform === 'win32' && docker && !/wsl2|microsoft/i.test(docker.kernel)) return { state: 'no-toolkit', card, text: `Docker cannot reach your ${card.name}: it uses Hyper-V. In Docker Desktop, turn on Settings → General → “Use the WSL 2 based engine”.` };
  if (platform === 'linux' && docker?.desktop) return { state: 'no-toolkit', card, text: `Docker Desktop for Linux cannot reach your ${card.name}. Docker Engine can.`, link: ['Install Docker Engine', 'https://docs.docker.com/engine/install/'] };
  if (platform === 'linux' && docker && !docker.nvidia) return { state: 'no-toolkit', card, text: `Docker cannot reach your ${card.name} yet. Install NVIDIA's Container Toolkit, then run this (it restarts Docker and every container that is running):`,
    command: 'sudo nvidia-ctk runtime configure --runtime=docker && sudo systemctl restart docker', link: ['Install the toolkit', 'https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html'] };
  return { state: 'ready', card, text: `${card.name}${card.memoryGb ? `, ${card.memoryGb} GB` : ''}` };
}
// vendors: PCI vendor numbers from Electron (works without a driver, on every system)
export async function findGpu(docker, vendors = [], platform = process.platform, env = process.env) {
  if (platform === 'darwin') return judgeGpu({ platform });
  return judgeGpu({ platform, docker, card: await smi(platform, env), present: vendors.includes(0x10de) || (platform === 'linux' && pciHasNvidia()) });
}

// ---- the computer ----
export function freeDisk(docker) { // where Docker keeps images. In Docker Desktop that is a virtual disk in the home folder
  try { const s = fs.statfsSync(process.platform === 'linux' && docker?.root && !docker.desktop ? docker.root : os.homedir()); return Math.floor(s.bavail * s.bsize / GB); } catch { return null; }
}
export const computer = (docker) => ({ cpus: os.cpus().length, memoryGb: Math.round(os.totalmem() / GB), dockerCpus: docker?.cpus || 0, dockerMemoryGb: Math.round((docker?.memory || 0) / GB), freeGb: freeDisk(docker) });

// ---- Windows: what Docker needs there ----
export async function windowsFacts(env = process.env) {
  const sys = path.join(env.SystemRoot || 'C:\\Windows', 'System32'), build = Number(os.release().split('.')[2]) || 0;
  const wslExe = path.join(env.ProgramW6432 || env.ProgramFiles || 'C:\\Program Files', 'WSL\\wsl.exe');
  const [cim, wsl] = await Promise.all([
    call(path.join(sys, 'WindowsPowerShell\\v1.0\\powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command', '$c=Get-CimInstance Win32_ComputerSystem;$p=@(Get-CimInstance Win32_Processor)[0];"$($c.HypervisorPresent)|$($p.VirtualizationFirmwareEnabled)|$($c.Manufacturer) $($c.Model)"'], { timeout: 15000 }),
    // System32\wsl.exe is on every Windows. Without WSL it only says “press any key to install” and waits, so the real one is asked
    fs.existsSync(wslExe) ? call(wslExe, ['--version'], { timeout: 15000, env: { WSL_UTF8: '1' } }) : null]);
  const [hyper, firmware, model = ''] = cim.out.trim().split('|'), version = /(\d+)\.(\d+)\.(\d+)/.exec((wsl?.out || '').replace(/\0/g, ''));
  const places = [path.join(env.ProgramFiles || 'C:\\Program Files', 'Docker\\Docker'), path.join(env.LOCALAPPDATA || 'C:\\', 'Programs\\DockerDesktop')], home = places.find((p) => fs.existsSync(path.join(p, 'Docker Desktop.exe'))) || '';
  // Windows in a virtual machine always sees a hypervisor: the one it runs in. That says nothing about running Linux inside it
  const guest = !/true/i.test(firmware || '') && /qemu|kvm|vmware|virtualbox|innotek|xen|parallels|bochs|virtual machine|standard pc/i.test(model);
  return { build, guest, virtualization: guest ? null : /true/i.test(hyper || '') || /true/i.test(firmware || '') ? true : /false/i.test(firmware || '') ? false : null, wsl: wsl?.ok && version ? version[0] : '', home };
}
const atLeast = (v, min) => { const a = v.split('.').map(Number), b = min.split('.').map(Number); for (let i = 0; i < 3; i++) if ((a[i] || 0) !== b[i]) return (a[i] || 0) > b[i]; return true; };

// The page shown when Docker is not ready: { title, text, steps: [{ state: 'ok' | 'todo' | 'unknown', title, text, command, link, button }] }. Pure, for the tests
export function dockerHelp({ platform, problem, facts = {}, user = '$USER' }) {
  const step = (state, title, text, more) => ({ state, title, text, ...more });
  if (platform === 'win32') {
    if (problem === 'windows-containers') return { title: 'Switch Docker to Linux containers', text: 'SceneClaw is a Linux container, and Docker Desktop is set to Windows containers.', steps: [
      step('todo', 'Switch the engine', 'You can also right-click the Docker whale near the clock and choose “Switch to Linux containers…”.', { button: ['switch-linux', 'Switch for me'] })] };
    if (problem === 'denied') return { title: 'Windows does not let you use Docker', text: 'Your Windows account is not in the group that may use Docker.', steps: [
      step('todo', 'Join the group', 'Open Terminal as administrator (right-click Start → Terminal (Admin)) and run this:', { command: `net localgroup docker-users "${facts.account || user}" /add` }),
      step('todo', 'Sign out of Windows and back in', 'Windows applies the change at the next sign-in. Then open SceneClaw again.')] };
    const { build = 0, guest = false, virtualization = null, wsl = '', home = '' } = facts, old = build > 0 && (build < 19045 || (build >= 22000 && build < 22631)), wslOk = !!wsl && atLeast(wsl, '2.1.5');
    return { title: home ? 'Docker Desktop is not running' : 'SceneClaw needs Docker Desktop', text: home ? 'Start it, and SceneClaw continues by itself.' : 'It is a one-time setup, with one restart. SceneClaw continues by itself as soon as Docker is ready.', steps: [
      step(!build ? 'unknown' : old ? 'todo' : 'ok', 'Windows is up to date', old ? 'Docker needs Windows 10 version 22H2, or Windows 11 version 23H2 or newer. Open Settings → Windows Update.' : 'Windows 10 22H2, or Windows 11 23H2 or newer.'),
      step(virtualization === null ? 'unknown' : virtualization ? 'ok' : 'todo', 'Virtualization is on', virtualization === false ? 'It is off. It is a setting of your computer itself (BIOS / UEFI), named Intel VT-x, AMD-V or SVM Mode. Microsoft shows how to reach it.' : virtualization ? 'Your processor can run Linux next to Windows.' : guest ? 'This Windows runs in a virtual machine. Docker works here only if that machine allows “nested virtualization”: it is a setting of the program it runs in.' : 'To check: Task Manager → Performance → CPU should say “Virtualization: Enabled”.',
        virtualization || guest ? {} : { link: ['Show me how', 'https://support.microsoft.com/en-us/windows/enable-virtualization-on-windows-c5578302-6e43-4b4b-a449-8ced115f58e1'] }),
      step(wslOk ? 'ok' : 'todo', 'WSL 2 is installed', wslOk ? `Version ${wsl}.` : `WSL is the part of Windows that runs Linux. ${wsl ? `You have ${wsl}; Docker needs 2.1.5 or newer.` : 'Open Terminal as administrator (right-click Start → Terminal (Admin)), run this, then restart Windows:'}`,
        wslOk ? {} : { command: wsl ? 'wsl --update' : 'wsl --install --no-distribution' }),
      step(home ? 'ok' : 'todo', 'Docker Desktop is installed', home ? 'Found on this computer.' : 'In its installer, keep “Use WSL 2 instead of Hyper-V” on. Docker is free for personal use and small businesses; larger companies need a paid plan.', home ? {} : { link: ['Get Docker Desktop', 'https://docs.docker.com/desktop/setup/install/windows-install/'] }),
      step('todo', 'Docker Desktop is running', 'The first time, open it and accept its terms. You can skip its sign-in. It is ready when it says “Engine running”.', home ? { button: ['start-docker', 'Start Docker Desktop'] } : {})] };
  }
  if (platform === 'darwin') return { title: problem === 'missing' ? 'SceneClaw needs Docker Desktop' : 'Docker Desktop is not running', text: 'SceneClaw continues by itself as soon as Docker is ready.', steps: [
    step(problem === 'missing' ? 'todo' : 'ok', 'Docker Desktop is installed', problem === 'missing' ? 'Choose the version for your Mac (Apple chip or Intel chip) and drag it to Applications. Docker is free for personal use and small businesses; larger companies need a paid plan.' : 'Found on this Mac.', problem === 'missing' ? { link: ['Get Docker Desktop', 'https://docs.docker.com/desktop/setup/install/mac-install/'] } : {}),
    step('todo', 'Docker Desktop is running', 'Open it once and accept its terms. It is ready when the whale in the menu bar stops moving.', problem === 'missing' ? {} : { button: ['start-docker', 'Start Docker Desktop'] }),
    step('unknown', 'On a Mac with an Apple chip', 'In Docker Desktop, turn on Settings → General → “Use Rosetta for x86_64/amd64 emulation”. SceneClaw runs much faster with it.')] };
  if (problem === 'denied') return { title: 'You may not use Docker yet', text: 'Docker is running, but your user is not allowed to talk to it.', steps: [
    step('todo', 'Join the docker group', 'Run this in a terminal. Anyone in this group can control the whole computer through Docker.', { command: `sudo usermod -aG docker ${user}` }), step('todo', 'Log out and back in', 'The change applies at the next login. Then open SceneClaw again.')] };
  return { title: problem === 'missing' ? 'SceneClaw needs Docker' : 'Docker is not running', text: 'SceneClaw continues by itself as soon as Docker is ready.', steps: [
    step(problem === 'missing' ? 'todo' : 'ok', 'Docker is installed', problem === 'missing' ? 'Docker has steps for every distribution. Choose Docker Engine if you want to use an NVIDIA graphics card.' : 'Found on this computer.', problem === 'missing' ? { link: ['Install Docker Engine', 'https://docs.docker.com/engine/install/'] } : {}),
    step('todo', 'Docker is running', problem === 'missing' ? 'After the installation, run:' : 'Your system may ask for your password. You can also run this:', { command: 'sudo systemctl enable --now docker', ...(problem === 'missing' ? {} : { button: ['start-docker', 'Start Docker'] }) })] };
}

export async function helpFor(problem) { return dockerHelp({ platform: process.platform, problem, user: os.userInfo().username, facts: process.platform === 'win32' ? { ...await windowsFacts(), account: `${process.env.USERDOMAIN || '.'}\\${os.userInfo().username}` } : {} }); }

// the buttons on that page. '' = asked to start; else what went wrong
export async function fix(id, docker) {
  const p = process.platform;
  if (id === 'switch-linux') { const { home } = await windowsFacts(), f = path.join(home, 'DockerCli.exe'); if (!home || !fs.existsSync(f)) return 'DockerCli.exe was not found. Use the Docker whale near the clock.'; const r = await call(f, ['-SwitchLinuxEngine'], { timeout: 60000 }); return r.ok ? '' : r.err || 'Docker did not switch.'; }
  if (id !== 'start-docker') return '';
  if (p === 'linux') { const r = await call('/usr/bin/systemctl', ['start', 'docker'], { timeout: 120000 }); return r.ok ? '' : r.err.trim() || 'Docker did not start.'; }
  if (docker.file) { const r = await docker.run(['desktop', 'start', '--detach'], { timeout: 60000 }); if (r.ok) return ''; } // Docker Desktop 4.37 and newer
  if (p === 'darwin') { const r = await call('/usr/bin/open', ['-a', 'Docker']); return r.ok ? '' : r.err.trim(); }
  const { home } = await windowsFacts(); if (!home) return 'Docker Desktop was not found.'; call(path.join(home, 'Docker Desktop.exe'), [], { timeout: 0 }); return '';
}
