import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { schema } from './summarize';
import type { Provider } from '../src/shared';
import type { Tokens } from '../src/usage';
import { claudeUsage, codexUsage } from './usage';
function env() {
  const e: NodeJS.ProcessEnv = {};
  for (const k of [
    'HOME',
    'PATH',
    'USER',
    'LOGNAME',
    'LANG',
    'TMPDIR',
    'TMP',
    'TEMP',
    'USERPROFILE',
    'APPDATA',
    'LOCALAPPDATA',
    'SystemRoot',
    'SYSTEMROOT',
    'WINDIR',
    'PATHEXT',
    'ProgramFiles',
    'ProgramFiles(x86)',
    'COMSPEC',
    'HOMEDRIVE',
    'HOMEPATH',
    'XDG_RUNTIME_DIR',
    'DBUS_SESSION_BUS_ADDRESS',
    'CODEX_HOME',
    'CLAUDE_CONFIG_DIR',
  ])
    if (process.env[k]) e[k] = process.env[k];
  return { ...e, NO_COLOR: '1', DISABLE_AUTOUPDATER: '1' };
}
function launch(name: Provider, args: string[], cwd: string, signal: AbortSignal) {
  const path = name === 'codex' ? process.env.TLDR_CODEX : process.env.TLDR_CLAUDE;
  const js = path?.endsWith('.js');
  return spawn(js ? process.execPath : path || name, js ? [path!, ...args] : args, {
    cwd,
    env: env(),
    shell: false,
    windowsHide: true,
    signal,
  });
}

function command(
  name: Provider,
  args: string[],
  cwd: string,
  input: string,
  signal: AbortSignal,
  report?: (tokens: Tokens | null) => void,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const timeout = AbortSignal.timeout(120000);
    const c = launch(name, args, cwd, AbortSignal.any([signal, timeout]));
    let out = '',
      err = '';
    c.stdout.setEncoding('utf8').on('data', (d) => {
      out += d;
      if (out.length > 2e6) c.kill();
    });
    c.stderr.on('data', (d) => {
      err = (err + d).slice(-8000);
    });
    c.once('error', () => reject(Error(timeout.aborted ? 'timeout' : 'offline')));
    c.stdin.on('error', () => {});
    c.stdin.end(input);
    c.once('close', (code) => {
      if (report && name === 'codex') {
        const turns = codexUsage(out);
        for (const turn of turns) report(turn);
        if (!turns.length && code === 0) report(null);
      }
      if (report && name === 'claude') {
        let result;
        try {
          result = JSON.parse(out);
        } catch {
          /* May be a CLI error. */
        }
        if (result?.usage || code === 0) report(claudeUsage(result?.usage));
        if (code === 0 && !result?.is_error) {
          if (typeof result?.result !== 'string') return reject(Error('invalid'));
          return resolve(result.result);
        }
      } else if (code === 0) return resolve(out.trim() || (input ? '' : err.trim()));
      const msg = err + ' ' + out;
      const failure = /unexpected argument|unknown (flag|feature|option)|unrecognized/i.test(msg)
        ? 'version'
        : /quota|usage limit|out of credits|rate limit|429/i.test(msg)
          ? 'limited'
          : /not logged|login|authenti|sign in|401|oauth/i.test(msg)
            ? 'auth'
            : 'offline';
      reject(Error(failure));
    });
  });
}
export async function withProvider<T>(
  name: Provider,
  model: string,
  signal: AbortSignal,
  work: (ask: (input: string) => Promise<string>) => Promise<T>,
  report: (tokens: Tokens | null) => void,
): Promise<T> {
  if (name === 'ollama') throw Error('model');
  const dir = mkdtempSync(join(tmpdir(), 'youtube-tldr-'));
  try {
    if (name === 'claude') {
      const status = await command(name, ['auth', 'status', '--text'], dir, '', signal).catch(() => {
        throw Error('auth');
      });
      if (
        !/Claude (?:Pro|Max|Team|Ultra|Enterprise|subscription)|claude\.ai/i.test(status) ||
        /API key/i.test(status)
      )
        throw Error('auth');
      return await work(async (input) => {
        const result = await command(
          'claude',
          [
            '--print',
            '--safe-mode',
            '--restricted',
            '--no-chrome',
            '--tools',
            '',
            '--strict-mcp-config',
            '--disable-slash-commands',
            '--no-session-persistence',
            '--permission-mode',
            'dontAsk',
            '--output-format',
            'json',
            '--system-prompt',
            'You are a text summarizer. Return JSON only. No tools.',
          ],
          dir,
          input,
          signal,
          report,
        );
        return result;
      });
    }
    const status = await command('codex', ['login', 'status'], dir, '', signal).catch(() => {
      throw Error('auth');
    });
    if (!/using ChatGPT/i.test(status)) throw Error('auth');
    const schemaPath = join(dir, 'schema.json'),
      resultPath = join(dir, 'result.json');
    writeFileSync(schemaPath, JSON.stringify(schema));
    return await work(async (input) => {
      rmSync(resultPath, { force: true });
      await command(
        'codex',
        [
          'exec',
          '--json',
          '--skip-git-repo-check',
          '--ephemeral',
          '--ignore-user-config',
          '--no-subagents',
          '--no-read-memories',
          '--web-search',
          'disabled',
          '--sandbox',
          'read-only',
          '--effort',
          'low',
          ...[
            'shell_tool',
            'unified_exec',
            'hooks',
            'plugins',
            'apps',
            'js_repl',
            'memories',
            'tool_search',
            'in_app_browser',
          ].flatMap((k) => ['--disable', k]),
          '-c',
          'approval_policy="never"',
          '-c',
          'project_doc_max_bytes=0',
          '--output-schema',
          schemaPath,
          '-o',
          resultPath,
          '-',
        ],
        dir,
        input,
        signal,
        report,
      );
      try {
        return readFileSync(resultPath, 'utf8');
      } catch {
        throw Error('invalid');
      }
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
