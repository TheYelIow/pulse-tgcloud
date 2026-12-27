import { api } from 'sdk';
import { ownerId, appUrl } from '../lib/config.js';
export default async function(message){
  if(!ownerId||message.from?.id!==ownerId||message.chat?.type!=='private'||message.text!=='/start')return;
  const msg={chat_id:ownerId,text:'Pulse — monitor your approved websites.'};
  if(appUrl)msg.reply_markup={inline_keyboard:[[{text:'Open Pulse',web_app:{url:appUrl}}]]};
  await api.sendMessage(msg);
}
