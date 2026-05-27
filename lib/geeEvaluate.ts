// Promisifies the callback-based `ee.ComputedObject.evaluate()` API.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function evaluate<T>(eeObj: any): Promise<T> {
  return new Promise((resolve, reject) => {
    eeObj.evaluate((result: unknown, err: unknown) => {
      if (err) reject(new Error(String(err)));
      else resolve(result as T);
    });
  });
}
