import net from 'node:net';
import { env } from '../config/env.js';

export async function scanBuffer(buffer: Buffer): Promise<'clean' | 'infected'> {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: env.CLAMAV_HOST, port: env.CLAMAV_PORT });
    let response = '';
    let finished = false;
    const finish = (error?: Error, result?: 'clean' | 'infected') => {
      if (finished) return;
      finished = true;
      socket.destroy();
      if (error) reject(error);
      else resolve(result ?? 'clean');
    };
    socket.setTimeout(env.CLAMAV_TIMEOUT_MS, () => finish(new Error('ClamAV scan timed out')));
    socket.on('error', (error) => finish(error));
    socket.on('data', (chunk) => {
      response += chunk.toString('utf8');
      if (response.includes('OK')) finish(undefined, 'clean');
      else if (response.includes('FOUND')) finish(undefined, 'infected');
      else if (response.includes('ERROR')) finish(new Error(`ClamAV error: ${response}`));
    });
    socket.on('connect', () => {
      socket.write('zINSTREAM\0');
      const chunkSize = 64 * 1024;
      for (let offset = 0; offset < buffer.length; offset += chunkSize) {
        const chunk = buffer.subarray(offset, Math.min(offset + chunkSize, buffer.length));
        const length = Buffer.alloc(4);
        length.writeUInt32BE(chunk.length, 0);
        socket.write(length);
        socket.write(chunk);
      }
      socket.write(Buffer.alloc(4));
    });
  });
}
