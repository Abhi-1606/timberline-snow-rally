// Runs every suite (or the ones named on the command line), several at a time.
const { spawn } = require('node:child_process');
const { readdirSync } = require('node:fs');
const { join, basename } = require('node:path');
const { cpus } = require('node:os');
const wanted = process.argv.slice(2);
const suites = readdirSync(__dirname).filter(
  f => f.endsWith('.cjs') && f !== 'run.cjs' && (!wanted.length || wanted.includes(basename(f, '.cjs')))
);
const software = process.env.TIMBERLINE_SOFTWARE === '1' || process.platform !== 'darwin';
const jobs = Number(process.env.TIMBERLINE_JOBS) || (software ? 1 : Math.max(1, Math.min(4, cpus().length >> 1)));
const limit = (software ? 600 : 240) * 1000;
const failed = [];
function run(file) {
  return new Promise(done => {
    const started = Date.now(),
      output = [];
    const child = spawn(process.execPath, [join(__dirname, file)], { cwd: join(__dirname, '..') });
    const timer = setTimeout(() => child.kill('SIGTERM'), limit);
    child.stdout.on('data', d => output.push(d));
    child.stderr.on('data', d => output.push(d));
    child.on('close', code => {
      clearTimeout(timer);
      console.log((code === 0 ? 'ok   ' : 'FAIL ') + basename(file, '.cjs').padEnd(18) + ((Date.now() - started) / 1000).toFixed(0) + ' s');
      if (code !== 0) {
        failed.push(file);
        const tail = Buffer.concat(output).toString().slice(-2500);
        console.log(tail);
        // On GitHub Actions the failure also becomes an annotation, which can be read without signing in.
        if (process.env.GITHUB_ACTIONS) {
          const text = (code === null ? 'Timed out. ' : '') + tail.slice(-1500);
          console.log(
            '::error title=' + basename(file, '.cjs') + '::' + text.replace(/%/g, '%25').replace(/\r/g, '').replace(/\n/g, '%0A')
          );
        }
      }
      done();
    });
  });
}
(async () => {
  if (!suites.length) {
    console.error('No matching suites.');
    process.exit(1);
  }
  // These play in real time, so they wait until the busy suites are done.
  const live = suites.filter(f => ['audio.cjs', 'play.cjs'].includes(f)),
    rest = suites.filter(f => !live.includes(f));
  const timed = rest.splice(0).reduce((out, f) => ((f === 'performance.cjs' ? out : rest).push(f), out), []);
  for (const queue of [rest, live])
    await Promise.all(
      Array.from({ length: jobs }, async () => {
        while (queue.length) await run(queue.shift());
      })
    );
  // Frame times are only fair with nothing else running.
  for (const file of timed) await run(file);
  console.log(failed.length ? failed.length + ' suite(s) failed: ' + failed.join(', ') : 'All suites passed.');
  process.exitCode = failed.length ? 1 : 0;
})();
