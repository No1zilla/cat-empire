/**
 * Сходящиеся расклады про запас. Решатель думает до нескольких секунд, а сервер отвечает
 * всем (и платежам тоже) одним потоком, поэтому подбирает расклады второй поток.
 * Запас пуст или поток не поднялся — раздаём случайный расклад и никого не задерживаем:
 * гонке до 40 урона сходимость нужна редко.
 */
import crypto from 'node:crypto';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { winnableSeed } from '../game/klondike.js';

const STOCK = 5;
const ROLE = 'klondike-dealer';
const random = () => crypto.randomBytes(4).readUInt32LE();

if (!isMainThread && workerData === ROLE) {
  parentPort.on('message', () => parentPort.postMessage(winnableSeed(random())));
}

export function createKlondikeDealer() {
  const ready = [];
  let asked = 0;
  let worker = null;
  let failed = false;

  function fill() {
    if (failed) return;
    if (!worker) {
      worker = new Worker(new URL(import.meta.url), { workerData: ROLE });
      worker.on('message', (seed) => {
        asked -= 1;
        ready.push(seed);
      });
      worker.on('error', (e) => {
        failed = true;
        console.error('klondike dealer:', e.message);
      });
      worker.unref();
    }
    for (; ready.length + asked < STOCK; asked += 1) worker.postMessage('next');
  }

  return {
    fill,
    take() {
      const seed = ready.shift() ?? random();
      fill();
      return seed;
    }
  };
}
