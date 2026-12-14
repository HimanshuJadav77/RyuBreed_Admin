import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { streamInstituteData } from '../src/controllers/domain/institute-data-domain.js';

function createFakeSseReqRes() {
  const req = new EventEmitter();
  req.params = { instituteId: 'inst_sse_1' };

  const res = new EventEmitter();
  res.headers = {};
  res.writableEnded = false;
  res.chunks = [];
  res.statusCode = 200;
  res.setHeader = (k, v) => { res.headers[k.toLowerCase()] = v; };
  res.flushHeaders = () => {};
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (body) => { res.body = body; return res; };
  res.write = (chunk) => { res.chunks.push(String(chunk)); return true; };
  res.end = () => { res.writableEnded = true; };
  return { req, res };
}

test('Phase 5 Admin SSE: attaches onSnapshot listeners, skips initial burst, emits change, and cleans up on close', async () => {
  let unsubscribedCount = 0;
  const snapshotCallbacks = new Map();

  const fakeDb = {
    collection() {
      return {
        doc() {
          return {
            collection(colName) {
              if (colName === 'settings') {
                return {
                  doc(docId) {
                    return {
                      onSnapshot(cb) {
                        snapshotCallbacks.set(`settings/${docId}`, cb);
                        cb({ exists: true, data: () => ({ value: [] }) });
                        return () => { unsubscribedCount += 1; };
                      },
                    };
                  },
                };
              }
              return {
                onSnapshot(cb) {
                  snapshotCallbacks.set(colName, cb);
                  // Initial snapshot burst should be ignored
                  cb({ docChanges: () => [{ type: 'added', doc: { id: 'init_1' } }] });
                  return () => { unsubscribedCount += 1; };
                },
              };
            },
          };
        },
      };
    },
  };

  const { req, res } = createFakeSseReqRes();
  await streamInstituteData(req, res, { getFirestoreImpl: () => fakeDb });

  assert.equal(res.headers['content-type'], 'text/event-stream; charset=utf-8');
  assert.ok(res.chunks.some((c) => c.includes('event: connected')));
  assert.equal(res.chunks.some((c) => c.includes('event: change')), false);

  // Trigger a live Firestore change from Flutter
  const studentsCb = snapshotCallbacks.get('students');
  assert.ok(studentsCb);
  studentsCb({
    docChanges: () => [{ type: 'modified', doc: { id: 'stu_live_1' } }],
  });

  await new Promise((r) => setTimeout(r, 260));
  const changeChunk = res.chunks.find((c) => c.includes('event: change'));
  assert.ok(changeChunk);
  assert.ok(changeChunk.includes('"entity":"students"'));
  assert.ok(changeChunk.includes('"id":"stu_live_1"'));

  // Disconnect client -> all 10 listeners (9 collections + 1 staff settings) must unsubscribe
  const expectedListeners = snapshotCallbacks.size;
  assert.equal(expectedListeners, 10);
  req.emit('close');
  assert.equal(unsubscribedCount, expectedListeners);
});

