/**
 * F8 offline create/edit then sync, on the emulator only (the shared phone's network is never
 * touched). Wi-Fi and mobile data are switched off with `svc` and always switched back on.
 */
export default {
  name: 'M1 - Offline create and edit, then sync',
  tags: ['m1', 'offline'],
  emulatorOnly: true,
  async run(ctx) {
    await ctx.maestro('01-setup.yaml');
    const net = (on) => {
      ctx.adb.shell('svc', 'wifi', on ? 'enable' : 'disable');
      ctx.adb.shell('svc', 'data', on ? 'enable' : 'disable');
    };
    try {
      net(false);
      await ctx.sleep(3000);
      await ctx.maestro('02-offline.yaml');
    } finally {
      net(true);
    }
    await ctx.sleep(5000);
    await ctx.maestro('03-synced.yaml');
  },
};
