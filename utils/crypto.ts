import aes from "aes-js";
import { cache } from "./cache";
import bcrypt from "bcrypt";

export const encodeAes = (data: string): string => {
  const encryptedBytes = new aes.ModeOfOperation.ctr(
    new TextEncoder().encode(process.env.ENCRYPTION_KEY),
    new aes.Counter(5),
  ).encrypt(aes.utils.utf8.toBytes(data));
  return Buffer.from(encryptedBytes).toString("hex");
};

export const decodeAes = (encryptedText: string): string => {
  const encryptedBytes = aes.utils.hex.toBytes(encryptedText);
  const decryptedByte = new aes.ModeOfOperation.ctr(
    new TextEncoder().encode(process.env.ENCRYPTION_KEY),
    new aes.Counter(5),
  ).decrypt(encryptedBytes);

  return Buffer.from(decryptedByte).toString();
};

export const base64Encode = (value: string): string => {
  return Buffer.from(value).toString("base64");
};

export const base64Decode = (value: string): string => {
  return Buffer.from(value, "base64").toString("utf8");
};

export async function generateUniqueString(length = 8) {
  const characters = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
  while (true) {
    let result = "";
    for (let i = 0; i < length; i++) {
      const randomIndex = Math.floor(Math.random() * characters.length);
      result += characters[randomIndex];
    }

    const exists = await cache.get(result);
    if (!exists) {
      await cache.set(result, "");
      return result;
    }
  }
}

export class Hash {
  static make(value: string) {
    return bcrypt.hashSync(value, 10);
  }

  static verify(value: string, hash: string) {
    return bcrypt.compareSync(value, hash);
  }
}
