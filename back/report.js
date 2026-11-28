const nodemailer = require('nodemailer');
const fs = require("fs");
const path = require("path");

//認証情報
const auth = {
  type: "OAuth2",
  user: fs.readFileSync(path.resolve(__dirname,"../secrets/mail_user.txt")).toString().replace(/\r?\n/g, ''),
  clientId: fs.readFileSync(path.resolve(__dirname,"../secrets/mail_clientId.txt")).toString().replace(/\r?\n/g, ''),
  clientSecret: fs.readFileSync(path.resolve(__dirname,"../secrets/mail_clientSecret.txt")).toString().replace(/\r?\n/g, ''),
  refreshToken: fs.readFileSync(path.resolve(__dirname,"../secrets/mail_refreshToken.txt")).toString().replace(/\r?\n/g, '')
};

const transport = {
  service: "gmail",
  auth
};

const transporter = nodemailer.createTransport(transport);

function send_email(text){
  const mailOptions = {
    from: 'raspi.server',
    to: auth.user,
    subject: "report",
    text: text
  };

  transporter.sendMail(mailOptions, (err, response) => {
    return err || response;
  });
}

module.exports = send_email;
