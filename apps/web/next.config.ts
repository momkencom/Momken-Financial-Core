import { PHASE_DEVELOPMENT_SERVER } from 'next/constants';
import type { NextConfig } from 'next';

export default function nextConfig(_phase: string): NextConfig {
  return {
    reactStrictMode: true,
    distDir: _phase === PHASE_DEVELOPMENT_SERVER ? '.next-dev' : '.next',
  };
}
