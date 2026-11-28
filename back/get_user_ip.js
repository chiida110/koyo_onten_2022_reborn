const crypto = require("./crypto_kai.js");

if(process.argv[2] && process.argv[3]) console.log(get_user_ip(process.argv[2], process.argv[3]));
else if (process.argv[2] || process.argv[3]) console.log("Sorry, but this function requires both user_id_long and date.");

function get_user_ip(user_id_long,day){ //input: (32桁の内部用16進数ID, "20220713"形式の日付文字列) output: (userのIP)
  const day_hex = "0"+Number(day).toString(16); //8桁の16進数
  const day_bytes = Buffer.from(day_hex, "hex"); //4バイト
  const id_key = Buffer.concat([day_bytes,day_bytes,day_bytes,day_bytes]); //16バイト
  const id_iv = id_key;

  return crypto.decrypt(user_id_long, "aes-128-cbc", id_key, id_iv);
}

module.exports = get_user_ip;
