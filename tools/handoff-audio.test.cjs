'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync(require('node:path').join(__dirname,'../ballroom-handoff.html'),'utf8');
const source=html.slice(html.indexOf('let currentVoice ='),html.indexOf('function playCodecSfx('));
function audioHarness(mode='resolve'){
 const audios=[];
 class Audio {constructor(path){if(mode==='throw')throw Error('unavailable');this.path=path;audios.push(this)}play(){return mode==='reject'?Promise.reject(Error('blocked playback')):Promise.resolve()}pause(){this.paused=true}}
 const c={Audio};vm.createContext(c);vm.runInContext(source+'\nthis.readState=()=>({current:currentVoice,done:voiceDone});',c);return {c,audios};
}
test('Rejected playback releases the handoff read-hold gate',async()=>{
 const {c}=audioHarness('reject');c.playHandoffVoice('voice.mp3');assert.equal(c.readState().done,false);await Promise.resolve();await Promise.resolve();assert.equal(c.readState().done,true);
});
test('A late ended/error callback from the previous line never completes the current voice',()=>{
 const {c,audios}=audioHarness();c.playHandoffVoice('first.mp3');c.playHandoffVoice('second.mp3');audios[0].onended();assert.equal(c.readState().done,false);audios[0].onerror();assert.equal(c.readState().done,false);audios[1].onended();assert.equal(c.readState().done,true);
});
test('A current media error releases the gate; stopping pauses the old voice',()=>{
 const {c,audios}=audioHarness();c.playHandoffVoice('voice.mp3');audios[0].onerror();assert.equal(c.readState().done,true);c.stopHandoffVoice();assert.equal(audios[0].paused,true);assert.equal(c.readState().current,null);
});
test('Missing audio and unavailable Audio construction keep subtitles progressing',()=>{
 for(const mode of ['resolve','throw']){const {c}=audioHarness(mode);c.playHandoffVoice('');assert.equal(c.readState().done,true);if(mode==='throw'){c.playHandoffVoice('voice.mp3');assert.equal(c.readState().done,true)}}
});
test('Starting another line pauses the preceding clip',()=>{
 const {c,audios}=audioHarness();c.playHandoffVoice('first.mp3');c.playHandoffVoice('second.mp3');assert.equal(audios[0].paused,true);assert.equal(c.readState().current,audios[1]);assert.equal(c.readState().done,false);
});
