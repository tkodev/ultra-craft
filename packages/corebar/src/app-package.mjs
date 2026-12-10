export const validAppPackage=value=>typeof value==='string'&&value.length<=200&&/^[a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z][a-zA-Z0-9_]*)+$/.test(value);
