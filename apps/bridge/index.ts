if ((process.env.ULTRA_CRAFT_MODE ?? 'local') !== 'local') {
  throw new Error('The bridge compatibility entry requires ULTRA_CRAFT_MODE=local');
}

await import('../server/src/start.ts');

export {};
