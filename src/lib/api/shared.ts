/**
 * One request at a time for something several screens ask for: whoever asks while it runs gets the same answer.
 * `fresh`: something just changed, so an answer already on its way is too old; it is asked for again after that one.
 */
export function sharedRequest() {
  let current: Promise<void> | null = null;
  const start = (send: () => Promise<void>) => (current = send().finally(() => { current = null; }));
  return {
    ask(send: () => Promise<void>, { fresh = false } = {}): Promise<void> {
      if (!current) return start(send);
      return fresh ? current.then(() => current ?? start(send)) : current;
    },
  };
}
