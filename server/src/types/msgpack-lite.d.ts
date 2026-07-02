declare module "msgpack-lite" {
  const msgpack: {
    encode: (value: unknown) => Buffer;
    decode: (buffer: Buffer) => unknown;
  };
  export default msgpack;
}