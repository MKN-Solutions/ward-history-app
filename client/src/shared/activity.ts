// "Is something in progress that an app update must not interrupt?" Uploading and
// adding photos each hold a busy token while active.
import { computed, ref } from 'vue';

const busyCount = ref(0);

export const isBusy = computed(() => busyCount.value > 0);

/** Mark work in progress. Call the returned function when it ends. */
export function beginBusy(): () => void {
  busyCount.value++;
  let ended = false;
  return () => {
    if (!ended) {
      ended = true;
      busyCount.value--;
    }
  };
}
