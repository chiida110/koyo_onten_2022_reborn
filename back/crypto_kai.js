const crypto = require("crypto");

//暗号化
crypto.encrypt = (raw="", method="", key=Buffer.alloc(0), iv=Buffer.alloc(0))=>{ //input: (生データ, method("aes-256-cbc"とか) key(Buffer), iv(Buffer), output: (暗号化された文字列(16進数))
  const cipher = crypto.createCipheriv(method, key, iv);
  let encrypted = cipher.update(raw);
  encrypted = Buffer.concat([encrypted, cipher.final()]); //encryptedはBuffer
  return encrypted.toString("hex"); //文字列
}

//復号化
crypto.decrypt = (cipher="", method="", key=Buffer.alloc(0), iv=Buffer.alloc(0))=>{ //input: (暗号(16進数), method("aes-256-cbc"とか) key(Buffer), iv(Buffer), output: (生データ)
  const encryptedText = Buffer.from(cipher, "hex"); //暗号をBufferにする
  const decipher = crypto.createDecipheriv(method, key, iv);
  let decrypted = decipher.update(encryptedText);
  decrypted = Buffer.concat([decrypted, decipher.final()]); //decryptedはBuffer
  return decrypted.toString();
}

module.exports = crypto;
