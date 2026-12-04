/**
 * Changes font scale and dark mode on a device for a run and always puts the original values
 * back (normal exit, error, Ctrl+C).
 */
import { makeAdb } from './adb.mjs';

export function readNightMode(adb) {
  const out = adb.shell('cmd', 'uimode', 'night');
  const m = out.match(/Night mode:\s*(\w+)/i);
  return m ? m[1].toLowerCase() : 'no';
}

export function createDeviceState(serial) {
  const adb = makeAdb(serial);
  const original = {
    fontScale: adb.getSetting('system', 'font_scale'),
    night: readNightMode(adb),
  };
  let restored = false;
  const restore = () => {
    if (restored) return;
    restored = true;
    adb.putSetting('system', 'font_scale', original.fontScale ?? '1.0');
    adb.shell(
      'cmd',
      'uimode',
      'night',
      ['yes', 'no', 'auto', 'custom_schedule', 'custom_bedtime'].includes(original.night)
        ? original.night
        : 'no',
    );
  };
  const onSignal = () => {
    restore();
    process.exit(130);
  };
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);
  process.once('exit', restore);
  return {
    adb,
    original,
    setFontScale: (v) => adb.putSetting('system', 'font_scale', String(v)),
    setNight: (on) => adb.shell('cmd', 'uimode', 'night', on ? 'yes' : 'no'),
    /** theme: light | dark | large (light at 200% font) */
    apply(theme) {
      this.setNight(theme === 'dark');
      this.setFontScale(theme === 'large' ? '2.0' : '1.0');
    },
    restore,
  };
}
