import { describe, expect, it } from 'vitest';
import { resolveApiBaseUrl } from './base-url.js';

describe('resolveApiBaseUrl', () => {
  it('routes staging web to the staging API instead of localhost', () => {
    const host = 'offside-web-staging.tasddc1569.workers.dev';
    const api = 'https://offside-api-staging.tasddc1569.workers.dev';
    expect(resolveApiBaseUrl(undefined, host)).toBe(api);
    expect(resolveApiBaseUrl('http://localhost:8787', host)).toBe(api);
  });

  it('keeps production hosts pinned to their APIs', () => {
    expect(resolveApiBaseUrl('http://localhost:8787', 'offside-lab.com')).toBe(
      'https://api.offside-lab.com',
    );
    expect(resolveApiBaseUrl(undefined, 'offside-web.tasddc1569.workers.dev')).toBe(
      'https://offside-api.tasddc1569.workers.dev',
    );
  });

  it('uses configured origin or localhost on other hosts', () => {
    expect(resolveApiBaseUrl('https://example.test', 'example.test')).toBe('https://example.test');
    expect(resolveApiBaseUrl(undefined, 'localhost')).toBe('http://localhost:8787');
    expect(resolveApiBaseUrl(undefined, undefined)).toBe('http://localhost:8787');
  });
});
