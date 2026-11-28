'use strict';

const http = require('http');
const path = require('path');
const fsp = require('fs').promises;
const fs = require("fs");

const mimes = {
    '.html': 'text/html',
    '.css': 'text/css',
    '.js': 'text/javascript'
};

const dir = path.resolve(__dirname, "../../", "html");
// console.log('プロセスのカレントディレクトリ (1)', path.resolve());
// console.log('プロセスのカレントディレクトリ (2)', process.cwd());
//
// console.log('実行ファイルのパス', process.argv[1]);
// console.log('実行ファイルの名前', path.basename(process.argv[1]));
// console.log('実行ファイルのディレクトリ', path.dirname(process.argv[1]));
//
// console.log('現在のファイルのパス', __filename);
// console.log('現在のファイルの名前', path.basename(__filename));
// console.log('現在のファイルのディレクトリ', __dirname);
//
// console.log('現在のファイルの一つ上のディレクトリ', path.resolve(__dirname, '..'));
// console.log('現在のファイルの二つ上のディレクトリ', path.resolve(__dirname, '..', '..'));

http.createServer((req, res) => {
    const start = process.hrtime(); // 開始時刻(ナノ秒)
    //res.endの再定義
    //元から定義されているres.endをラップ
    //let a = 1;
    //a = 1 + a; (a = 2)と同意
    res.end = ((end) => function () { // 終了時にログ出力
        const delta = process.hrtime(start); // 時刻の差
        console.log(res.statusCode + '', req.method, req.url,
            (delta[0] * 1e9 + delta[1]) / 1e6, 'msec');
        end.apply(this, arguments); //引数end = res.endのこと (=res.end.apply(this,arguments))
    }) (res.end); //ここのres.endは元の定義

    const file = path.join(dir, req.url); // 実際のファイル名
    if (!file.startsWith(dir)){ // 悪意のある要求は除外
        return resError(418, new Error('malicious? ' + file));
    }

    function fileStat(file){ //ファイルの状態(file:0,directory:1) Promise型
      return new Promise(async (resolve,reject)=>{
        const stat = await fsp.stat(file).catch(e => reject(e) /*Promiseの返り値はError statはundefined*/);
        if(stat == undefined) return;
        if(stat.isDirectory()) resolve(1);
        else resolve(0);
      });
    }

    (async ()=>{
      const stat = await fileStat(file).catch(e => resError(404,e));
      if(stat == undefined) return;
      if(stat){ //directory
        if (!req.url.endsWith('/')) return resRedirect(301, req.url + '/'); //リダイレクト

        // const file2 = path.join(file, 'index.html');
        // const stat2 = await fileStat(file2).catch(() => -1);
        // if(stat2 == -1) resDir(file); //index.htmlなければディレクトリの中身
        // else resFile(file2) //あればindex.html
        resDir(file);
      }
      else resFile(file); //file
    })();

    function resFile(file) { // ファイルを応答
        res.writeHead(200, {'content-type':
            mimes[path.extname(file)] || 'text/plain'});
        fs.createReadStream(file).on('error', resError).pipe(res); //errorイベントが発生すればresErrorを実行
    }

    async function resDir(dir) { // ディレクトリ一覧
        const names = await fsp.readdir(dir).catch(e => resError(500,e)); //namesはディレクトリ内のファイル名
        if(names == undefined) return;

        res.writeHead(200, {'content-type': 'text/html'}); //URLの貼り付け
        let len = names.length;
        for(let i=0; i<len; i++){
          const x = names[i];
          let text = '<a href="' + x + '">' + x + '</a>';
          const stat = await fileStat(path.join(dir, x)).catch(e => resError(404,e));
          if(stat == 1) text += "/";
          names[i] = text;
        }
        res.end('<pre>'+names.join('\n')+'</pre>');
        //配列の要素同士を"\n"で接続
    }

    function resRedirect(code, loc) { // リダイレクトさせる
        res.writeHead(code, {location: loc});
        res.end(code + ' ' + http.STATUS_CODES[code] + '\n' + loc);
    }

    function resError(code, err) { // エラー応答
        if (code instanceof Error){
           err = code;
           code = 500;
        }
        res.writeHead(code, {'content-type': 'text/plain'});
        res.end(code + ' ' + http.STATUS_CODES[code] + '\n' + err.toString().replace(dir, '*'));
    }

}).listen(process.env.PORT || 1137); // ポートをListenする (環境変数か1137)
console.log("started");
