const fs = require("fs");
const path = require("path");
const mysql = require('mysql2');
const mysqlp = require("./mysqlPromise.js");
const utf = require("./utf.js");

// DBに接続する設定情報
const pool = mysql.createPool({
  host : fs.readFileSync(path.resolve(__dirname,"../secrets/db_container_name.txt")).toString().replace(/\r?\n/g, ''),
  user : fs.readFileSync(path.resolve(__dirname,"../secrets/db_username.txt")).toString().replace(/\r?\n/g, ''),
  password: fs.readFileSync(path.resolve(__dirname,"../secrets/db_password.txt")).toString().replace(/\r?\n/g, ''),
  port: 3306,
  database: "chat"
});

let query = "";
if(process.argv[2] && process.argv[3] && process.argv[4] && process.argv[5]){
  const until = process.argv[4].slice(0,10)+" "+process.argv[4].slice(11);
  const reason = utf.array_to_string(utf.encodeUTF16(process.argv[5]));
  if(process.argv[2] == "ban"){
    query = `update user_state set banned_until="${until}", ban_reason="${reason}" where user_ip="${process.argv[3]}"`;
    console.log(`Executing... : ${query}`);
  } else if(process.argv[2] == "mute"){
    query = `update user_state set muted_until="${until}", mute_reason="${reason}" where user_ip="${process.argv[3]}"`;
    console.log(`executing... : ${query}`);
  } else {
    console.log("You must input either 'ban' or 'mute' for the first argument.");
    return
  }
} else {
  console.log('Sorry, but you need to input ban/mute, user_ip, until, reason');
  return
}

mysqlp.queryp(pool,query)
.then(()=>{
  console.log("updated...");
  return mysqlp.queryp(pool,`select * from user_state where user_ip="${process.argv[3]}"`)
}).then((res)=>{
  console.log(res);
}).catch(err => {
  console.log("Error: "+err);
}).finally(()=>{
  pool.end(); //接続を閉じないとプロセスが終了しない
});
