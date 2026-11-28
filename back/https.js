'use strict';

const https = require("https");
const http = require("http");
const path = require("path");
const fsp = require("fs").promises;
const fs = require("fs");
const url = require("url");

const options = {
  cert: fs.readFileSync(path.resolve(__dirname,"../secrets/fullchain.pem")),
  key: fs.readFileSync(path.resolve(__dirname,"../secrets/privkey.pem"))
};

const mimes = { //ここに書く
  '.aac':	'audio/aac',
  '.abw':	'application/x-abiword',
  '.arc':	'application/x-freearc',
  '.avi':	'video/x-msvideo',
  '.azw':	'application/vnd.amazon.ebook',
  '.bin':	'application/octet-stream',
  '.bmp':	'image/bmp',
  '.bz':	'application/x-bzip',
  '.bz2':	'application/x-bzip2',
  '.csh':	'application/x-csh',
  '.css':	'text/css',
  '.csv':	'text/csv',
  '.doc':'application/msword',
  '.docx':	'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.eot':'application/vnd.ms-fontobject',
  '.epub':	'application/epub+zip',
  '.gz':	'application/gzip',
  '.gif': 'image/gif',
  '.htm':'text/html',
  '.html':'text/html',
  '.ico':	'image/vnd.microsoft.icon',
  '.ics':	'text/calendar',
  '.jar':	'application/java-archive',
  '.jpeg':'image/jpeg',
  '.jpg':	'image/jpeg',
  '.js':'text/javascript',
  '.json':'application/json',
  '.jsonld':'application/ld+json',
  '.mid':'audio/midi',
  '.midi':	'audio/midi',
  '.mjs':	'text/javascript',
  '.mp3':'audio/mpeg',
  '.mpeg':'video/mpeg',
  '.mpkg':'application/vnd.apple.installer+xml',
  '.odp':	'application/vnd.oasis.opendocument.presentation',
  '.ods':	'application/vnd.oasis.opendocument.spreadsheet',
  '.odt':	'application/vnd.oasis.opendocument.text',
  '.oga':	'audio/ogg',
  '.ogv':'video/ogg',
  '.ogx':	'application/ogg',
  '.opus':'audio/opus',
  '.otf':'font/otf',
  '.png':	'image/png',
  '.pdf':'application/pdf',
  '.php':	'application/x-httpd-php',
  '.ppt':	'application/vnd.ms-powerpoint',
  '.pptx':'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.rar':'application/vnd.rar',
  '.rtf':	'application/rtf',
  '.sh':'application/x-sh',
  '.svg':	'image/svg+xml',
  '.swf':	'application/x-shockwave-flash',
  '.tar':	'application/x-tar',
  '.tif':'image/tiff',
  '.tiff':'image/tiff',
  '.ts': 'video/mp2t',
  '.ttf':	'font/ttf',
  '.txt':	'text/plain',
  '.vsd':'application/vnd.visio',
  '.wav':'audio/wav',
  '.weba':'audio/webm',
  '.webm':'video/webm',
  '.webp':'image/webp',
  '.woff':'font/woff',
  '.woff2':'font/woff2',
  '.xhtml':'application/xhtml+xml',
  '.xls':'application/vnd.ms-excel',
  '.xlsx':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.xml':'application/xml',
  '.xul':'application/vnd.mozilla.xul+xml',
  '.zip':'application/zip',
  '.3gp':'video/3gpp',
  '.3g2':'video/3gpp2',
  '.7z':'application/x-7z-compressed'
};

// const queryData = url.parse(request.url, true).query;

const dir = path.resolve(__dirname, "../", "front");
console.log(dir);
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

https.createServer(options, (req, res) => {
    const start = process.hrtime(); // 開始時刻(ナノ秒)
    //res.endの再定義 ?
    //元から定義されているres.endをラップ\
    //let a = 1;
    //a = 1 + a; (a = 2)と同意
    res.end = ((end) => function () { // 終了時にログ出力
        const delta = process.hrtime(start); // 時刻の差
        console.log(res.statusCode + '', req.method, req.url,
            (delta[0] * 1e9 + delta[1]) / 1e6, 'msec', new Date());
        end.apply(this, arguments); //引数end = res.endのこと (=res.end.apply(this,arguments))
    }) (res.end); //ここのres.endは元の定義
    // console.log(req.url);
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
      if (req.url.match(/\/\./)){
        resError(404,new Error());
        return
      }
      if(stat){ //directory
        if (!req.url.endsWith('/')){
          resRedirect(301, req.url + '/') //リダイレクト
          return;
        }

        // const file2 = path.join(file, 'index.html');
        // const stat2 = await fileStat(file2).catch(() => -1);
        // if(stat2 == -1) resDir(file); //index.htmlなければディレクトリの中身
        // else resFile(file2) //あればindex.html

        // resDir(file);
        res.writeHead(200, {'content-type': 'text/html'});
        res.end('<p>This is a directory.</p>');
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
          const stat = await fileStat(path.join(dir, x)).catch(e => e);
          if(stat == 1) names[i] = '<a href="' + req.url + x + '/">' + x + '/</a>'; //directory
          else names[i] = '<a href="' + req.url + x + '">' + x + '</a>';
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

}).listen(1137);
console.log("started");
