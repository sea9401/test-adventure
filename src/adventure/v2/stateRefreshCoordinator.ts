/** Instance-local, in-flight only. Later refreshes require a fresh trailing read. */
export function createStateRefreshCoordinator<T>(read: () => Promise<T>, apply: (value: T) => void) {
  let generation = 0;
  let dirty = false;
  let pending: Promise<void> | undefined;
  return {
    refresh(): Promise<void> {
      generation += 1;
      dirty = true;
      if (!pending) {
        pending = Promise.resolve().then(async () => {
          try {
            while (dirty) {
              dirty = false;
              const started = generation;
              try {
                const value = await read();
                if (started === generation) apply(value);
              } catch (error) {
                if (!dirty) throw error;
              }
            }
          } finally {
            // Clear synchronously with the drain, avoiding a lost refresh in a
            // separate Promise.finally microtask after the last response.
            pending = undefined;
          }
        });
      }
      return pending;
    },
    invalidate() {
      generation += 1;
      dirty = false;
    },
  };
}

/**
 * apply 가 false 를 돌려주면(읽는 동안 다른 응답이 상태를 고쳐 버려진 값) 고쳐진 뒤의
 * 상태를 다시 읽는다. 그대로 끝내면 새로고침을 부른 쪽의 결과가 화면에 나타나지 않는다.
 * 수정이 이어지는 동안 끝없이 읽지 않도록 잇단 다시 읽기는 maxRereads 번에서 멈춘다.
 */
export function createRereadingStateRefreshCoordinator<T>(
  read: () => Promise<T>,
  apply: (value: T) => boolean,
  maxRereads: number,
) {
  let rereads = 0;
  const coordinator = createStateRefreshCoordinator<T>(read, (value) => {
    if (apply(value)) {
      rereads = 0;
      return;
    }
    if (rereads < maxRereads) {
      rereads += 1;
      void coordinator.refresh();
    } else {
      rereads = 0;
    }
  });
  return coordinator;
}
