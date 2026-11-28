const crypto = require("./crypto_kai.js");

const chars = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";

function get_user_id(ip=""){ //input: (ipアドレス) output: (object{ user_id_long, user_id })
  const cur_time = new Date();
  const year = cur_time.getFullYear();
  let month = cur_time.getMonth()+1;
  if(month < 10) month = "0"+month;
  let date = cur_time.getDate();
  if(date < 10) date = "0"+date;

  const today = ""+year+month+date;

  const today_hex = "0"+Number(today).toString(16); //8桁の16進数
  const today_bytes = Buffer.from(today_hex, "hex"); //4バイト
  const id_key = Buffer.concat([today_bytes,today_bytes,today_bytes,today_bytes]); //16バイト
  const id_iv = id_key;

  const user_id_long = crypto.encrypt(ip,"aes-128-cbc", id_key, id_iv); //32桁以上の16進数 (IPv4は32桁)

  let id_num_vec = [0]; //ただし累積和
  user_id_long.split("").forEach(num => {
    const charcode = num.charCodeAt(0);
    let hex_num;
    if(charcode > 60) hex_num = charcode - 87; //a-f
    else hex_num = charcode - 48; //0-9

    const add_number = id_num_vec[id_num_vec.length-1] + hex_num;
    id_num_vec.push(add_number);
  });

  let user_id = "";
  for(let i=1; i<=8; i++){
    const sum = id_num_vec[4*i]-id_num_vec[4*(i-1)];
    user_id += chars[sum];
  }

  return {
    user_id_long: user_id_long,
    user_id: user_id
  }
}

if(process.argv[2]) console.log(get_user_id(process.argv[2])); //for terminal (charsの初期化後に実行する)

module.exports = get_user_id;
