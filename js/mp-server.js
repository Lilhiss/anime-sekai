// Server-driven multiplayer (2026-11-30): Classic, Score Race and Survival on every format,
// character multiple choice included (phase 2: the server builds those 4 options itself).
// The database runs these games: mp_tick() (every second) and mp_submit_answer() pick questions,
// keep the clock, grade answers, reveal them and end the game, then announce each change on the
// lobby channel as 'srv_state'. Browsers only show that state and send answers. The answer is
// never sent before the round ends. Any tab that missed a message (background, reconnect, rejoin)
// re-reads the state with mp_srv_public and jumps straight to "now".
// Loads after multiplayer.js, lobby.js and modes.js; those call into here behind mpSrvMode().

let mpSrvLast=null;          // last state applied
let mpSrvOffset=0;           // server clock minus this browser's clock, in ms
let mpSrvRevealedQ=-1;       // question whose reveal is on screen
let mpSrvVoidedQ=-1;         // question whose void banner is on screen
let mpSrvEnded=false;        // results already shown for this game
let mpSrvMine=null;          // {q, correct, userAns} this player's final answer for the live question
let mpSrvTimedOut=-1;        // question this player ran out of time on
let mpSrvSending=false;      // an answer is on its way
let mpSrvWatchTimer=null;

function mpSrvMode(){
  return lobbyMode==='race'||lobbyMode==='classic'||lobbyMode==='survival'||lobbyMode==='slowreveal'||lobbyMode==='potato';
}
function mpSrvNow(){return Date.now()+mpSrvOffset;}
function mpSrvResetGame(){
  mpSrvLast=null;mpSrvRevealedQ=-1;mpSrvVoidedQ=-1;mpSrvEnded=false;mpSrvMine=null;mpSrvTimedOut=-1;mpSrvSending=false;
}

// Host: start the game on the server (replaces mp_reset_lobby_progression + the first advance)
async function mpSrvStart(startingLives){
  mpSrvResetGame();
  const topics=lobbyIsGeneral?[]:(lobbyTopics||[]).filter(t=>t&&t.name).map(t=>({type:t.type||'anime',name:t.name}));
  const cfg={mode:lobbyMode,format:lobbyFormat,topics,time_limit:raceTimeLimit,
    q_cap:lobbyMode==='survival'?survivalQuestionLimit:selectedQuestionLimit,race_target:mpRaceTarget,target:srTargetScore,
    fuse_min:hpFuseMin,fuse_max:hpFuseMax,order:Array.isArray(hpTurnOrder)?hpTurnOrder:[]};
  const{data,error}=await sb.rpc('mp_srv_start',{p_lobby_id:currentLobbyId,p_cfg:cfg,p_starting_lives:startingLives});
  if(error||!data||!data.ok){console.error('mp_srv_start failed',error||data);return false;}
  if(data.state)mpSrvApply(data.state);
  return true;
}

// Countdown finished (host and players): show whatever the server is at, or wait for it
function mpSrvAfterCountdown(){
  mpSrvWatch();
  if(mpSrvLast&&mpSrvLast.phase!=='countdown'){const s=mpSrvLast;mpSrvLast=null;mpSrvApply(s);}
  else mpSrvFetch();
}

async function mpSrvFetch(){
  if(!currentLobbyId)return;
  try{
    const{data,error}=await sb.rpc('mp_srv_public',{p_lobby_id:currentLobbyId});
    if(!error&&data)mpSrvApply(data);
  }catch(e){}
}

// Safety net: if the next change is overdue (dropped message, sleeping tab), ask the server.
function mpSrvWatch(){
  clearInterval(mpSrvWatchTimer);
  mpSrvWatchTimer=setInterval(()=>{
    if(!lobbyInGame||!mpSrvMode()){clearInterval(mpSrvWatchTimer);mpSrvWatchTimer=null;return;}
    const s=mpSrvLast;
    if(!s||!s.phase_ends_at||mpSrvNow()>Date.parse(s.phase_ends_at)+2500)mpSrvFetch();
  },2000);
}
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='visible'&&lobbyInGame&&mpSrvMode())mpSrvFetch();
});

// Adopt the server's player list (scores, lives, eliminations) without losing local round flags
function mpSrvSyncPlayers(list){
  if(!Array.isArray(list))return;
  list.forEach(sp=>{
    const p=lobbyPlayers.find(lp=>lp.userId===sp.user_id||lp.name===sp.name);
    if(!p)return;
    p.score=sp.score;p.lives=sp.lives;p.eliminated=!!sp.eliminated;p.connected=sp.connected!==false;
  });
  const me=list.find(sp=>sp.user_id===currentUserId);
  if(me){score=me.score;lives=me.lives;}
}

// One entry point for every state message: broadcast, row change, fetch
function mpSrvApply(st){
  if(!st||st.server_driven===false)return;
  if(st.lobby_id&&currentLobbyId&&st.lobby_id!==currentLobbyId)return;
  // Never step backwards: an older message arriving late is ignored
  if(mpSrvLast&&st.q_index<mpSrvLast.q_index)return;
  if(mpSrvLast&&st.q_index===mpSrvLast.q_index&&mpSrvPhaseRank(st.phase)<mpSrvPhaseRank(mpSrvLast.phase))return;
  if(mpSrvLast&&st.q_index===mpSrvLast.q_index&&st.phase===mpSrvLast.phase&&typeof st.now==='number'&&st.now<mpSrvLast.now)return;
  if(typeof st.now==='number')mpSrvOffset=st.now-Date.now();
  mpSrvLast=st;
  if(st.cfg){
    if(st.cfg.target)srTargetScore=st.cfg.target;
    if(st.cfg.race_target)mpRaceTarget=st.cfg.race_target;
    if(st.cfg.q_cap){if(lobbyMode==='survival')survivalQuestionLimit=st.cfg.q_cap;else selectedQuestionLimit=st.cfg.q_cap;}
  }
  mpSrvSyncPlayers(st.players);
  // Hot Potato: the server's turn order and holder drive hpActivePlayer() and the turn banner
  if(st.hp&&Array.isArray(st.hp.order)&&st.hp.order.length){hpTurnOrder=st.hp.order;if(typeof st.hp.idx==='number')hpActiveIdx=st.hp.idx;}
  const onQuiz=document.getElementById('page-mp-quiz')?.classList.contains('active');
  if(st.game_over){
    if(!mpSrvEnded&&(onQuiz||lobbyInGame)){
      mpSrvEnded=true;clearInterval(mpSrvWatchTimer);mpSrvWatchTimer=null;
      // Let the last reveal sink in if it just happened, then show results
      setTimeout(()=>{if(document.getElementById('page-mp-quiz')?.classList.contains('active')||lobbyInGame)mpEndGame();},300);
    }
    return;
  }
  if(!onQuiz)return; // still on the countdown; mpSrvAfterCountdown applies mpSrvLast
  if(lobbyMode==='slowreveal'){mpSrvSrApply(st);renderMPScoreboard();renderMPHUD();return;}
  if((st.phase==='question'||st.phase==='reveal')&&st.current_question&&st.q_index>mpShownDbQIndex){
    mpSrvShowQuestion(st);
  }
  if(st.phase==='reveal'&&st.revealed&&st.q_index===mpShownDbQIndex){
    if(mpSrvRevealedQ!==st.q_index)mpSrvReveal(st);
    else if(st.revealed.voided&&mpSrvVoidedQ!==st.q_index)mpSrvShowVoid(st);
  }
  renderMPScoreboard();renderMPHUD();
}
function mpSrvPhaseRank(p){return p==='countdown'?0:p==='question'?1:p==='reveal'?2:p==='ended'?3:0;}

function mpSrvShowQuestion(st){
  clearInterval(mpAutoNextInterval);
  // hpActiveIdx comes from the server (Hot Potato's holder); 0 would hand the turn to the first player
  mpResetRoundState({qIndex:st.q_index-1,hpActiveIdx:st.hp&&typeof st.hp.idx==='number'?st.hp.idx:0,mpTiebreakerPlayers:Array.isArray(st.tiebreak_names)?st.tiebreak_names:[]});
  document.getElementById('mpQCardFeedback').style.display='none';
  const rw=document.getElementById('mpReportWrap');if(rw)rw.style.display='none';
  const an=document.getElementById('mpAutoNext');if(an)an.textContent='';
  const card=document.querySelector('#page-mp-quiz .q-card');if(card)card.classList.remove('answered');
  document.getElementById('mpQLoading').style.display='none';
  mpDbQIndex=st.q_index;mpShownDbQIndex=st.q_index;
  mpSrvMine=null;mpSrvSending=false;
  if(st.question_time_limit)raceTimeLimit=st.question_time_limit;
  currentQData=Object.assign({},st.current_question);
  // The timer bar follows the server clock, so a tab that shows the question late is not given extra time
  mpSrvQStart=st.question_started_at?Date.parse(st.question_started_at)-mpSrvOffset:null;
  // Hot Potato's fuse is secret and lives on the server; the local timer must never end the turn
  mpShowQuestion(currentQData,lobbyMode==='potato'?9999:null);
  // Players the server already counts as answered (e.g. this tab rejoined after answering)
  const me=(st.players||[]).find(p=>p.user_id===currentUserId);
  if(me&&me.answered){answered=true;mpSrvLockInputs();}
}
let mpSrvQStart=null;

function mpSrvLockInputs(){
  document.querySelectorAll('#mpAnswersGrid .ans').forEach(a=>a.classList.add('locked'));
  const inp=document.getElementById('mpTypeInput');if(inp){inp.disabled=true;inp.classList.remove('sending');}
  const btn=document.getElementById('mpTypeSubmitBtn');if(btn)btn.disabled=true;
}

// Round over: show the answer to everyone, then a "Next in" label until the server moves on
function mpSrvReveal(st){
  const rv=st.revealed;
  mpSrvRevealedQ=st.q_index;
  clearInterval(timerInterval);mpCancelBackup(mpActiveFuseBackupId);
  mpSrvLockInputs();
  const isMC=Array.isArray(currentQData&&currentQData.options);
  if(currentQData){
    currentQData.answer=isMC?rv.answer_idx:rv.answer_text;
    currentQData.alt_answers=Array.isArray(rv.alt_texts)?rv.alt_texts:[];
  }
  const last=quizHistory[quizHistory.length-1];if(last){last.correctAns=rv.answer_text;}
  if(isMC&&typeof rv.answer_idx==='number'){
    const opts=document.querySelectorAll('#mpAnswersGrid .ans');
    if(opts[rv.answer_idx])opts[rv.answer_idx].classList.add('correct');
  }
  const mine=mpSrvMine&&mpSrvMine.q===st.q_index?mpSrvMine:null;
  if(lobbyMode==='potato'&&rv.hp){mpSrvHpReveal(st,rv,mine,last);return;}
  const blocked=mpTiebreakerPlayers.length>0&&!mpTiebreakerPlayers.includes(currentUser);
  // Spectators (tiebreak, or already out when the question started) were marked answered when it
  // was shown; anyone else without a final answer ran out of time, even if this reveal just put them out
  const spectating=blocked||(answered&&mpSrvTimedOut!==st.q_index);
  if(mine&&mine.correct){
    // Feedback already showed at answer time; refresh the card so it lists every accepted answer
    mpSrvRenderAnswer(rv.answer_text);
  } else if(mine){
    mpShowFeedback(false,rv.answer_text,mine.userAns,null,null,false,null,true);
  } else if(spectating){
    mpShowFeedback(false,rv.answer_text,null,'The answer','​',true);
  } else {
    answered=true;
    if(last){last.userAns='(timed out)';last.correct=false;}
    mpShowFeedback(false,rv.answer_text,'(timed out)',"Time's up!",null,false,null,true);
  }
  if(rv.voided)mpSrvShowVoid(st);
  else mpSrvNextLabel(st,!!rv.last);
  if(isHost)lobbyPlayers.forEach(p=>{mpRollingWindowRecord(p.name,mpFlagsThisQuestion.has(p.name)?'flagged':'null');});
}

function mpSrvRenderAnswer(text){
  const qt=document.getElementById('mpQuestionText');if(!qt||!currentQData)return;
  const sub=currentQData.submitted_by?`<div class="q-answer-sub">Question submitted by <span class="q-answer-sub-name">${currentQData.submitted_by}</span></div>`:'';
  qt.innerHTML=`${sceneLogoHTML(currentQData)}${answerRevealHTML(text,currentQData,currentQData._match)}${sub}`;
}

function mpSrvNextLabel(st,isLast){
  const el=document.getElementById('mpAutoNext');if(!el)return;
  clearInterval(mpAutoNextInterval);
  if(isLast){el.textContent='Wrapping up…';return;}
  const end=st.phase_ends_at?Date.parse(st.phase_ends_at):mpSrvNow()+5000;
  const draw=()=>{const t=Math.ceil((end-mpSrvNow())/1000);el.textContent=t>0?`Next in ${t}s`:'';if(t<=0)clearInterval(mpAutoNextInterval);};
  draw();mpAutoNextInterval=setInterval(draw,250);
}

function mpSrvShowVoid(st){
  mpSrvVoidedQ=st.q_index;
  clearInterval(mpAutoNextInterval);
  const el=document.getElementById('mpAutoNext');
  if(el)el.innerHTML='<span style="color:#f87171">⚠️ Question voided. Flagged by multiple players, no points awarded.</span>';
  const rb=document.getElementById('mpReportFlagBtn');
  if(rb){rb.disabled=true;rb.style.opacity='.4';rb.style.pointerEvents='none';}
  renderMPHUD();renderMPScoreboard();
}

// ── Answers ──────────────────────────────────────────────────
async function mpSrvAnswerMC(idx,el,qData){
  if(answered||mpSrvSending)return;
  if(mpTiebreakerPlayers.length>0&&!mpTiebreakerPlayers.includes(currentUser))return;
  answered=true;answeredQIndex=qIndex;mpSrvSending=true;
  const q=mpDbQIndex;
  const allAns=document.querySelectorAll('#mpAnswersGrid .ans');allAns.forEach(a=>a.classList.add('locked'));
  el.classList.add('sent'); // instant reaction while the server checks it
  const pick=qData.options[idx];
  let res;
  try{res=await sb.rpc('mp_submit_answer',{p_lobby_id:currentLobbyId,p_user_id:currentUserId,p_q_index:q,p_choice_idx:idx,p_choice_text:null,p_mode:lobbyMode});}
  catch(e){res={error:e};}
  mpSrvSending=false;
  el.classList.remove('sent');
  const data=res&&res.data;
  if(res.error||!data){
    // Network problem: let them pick again
    answered=false;allAns.forEach(a=>a.classList.remove('locked'));
    if(typeof showLobbyToast==='function')showLobbyToast('⚠️ Connection hiccup. Pick again.','warning');
    return;
  }
  if(q!==mpShownDbQIndex)return; // the round moved on while this was in flight
  if(!data.accepted&&data.reason!=='already_answered')return; // round over: the reveal will follow
  const correct=!!data.correct;
  quizHistory[quizHistory.length-1].userAns=pick;quizHistory[quizHistory.length-1].correct=correct;
  mpSrvMine={q,correct,userAns:pick};
  if(correct){
    el.classList.add('correct');
    lastPtsEarned=data.points||0;if(typeof data.new_score==='number')score=data.new_score;
    mpShowFeedback(true,data.answer_text||pick,pick,null,null,false,null,true);
    mpSyncFeedbackScore(true,pick);
  } else {
    el.classList.add('wrong');sfxWrong();
    lastPtsEarned=0;if(typeof data.new_lives==='number')lives=data.new_lives;
    const me=lobbyPlayers.find(p=>p.name===currentUser);if(me){me.roundAnswered=true;me.roundCorrect=false;me.lives=lives;}
    if(rtChannel)rtChannel.send({type:'broadcast',event:'answer_submitted',payload:{name:currentUser,score,lives,eliminated:!!(me&&me.eliminated),roundAnswered:true,roundCorrect:false,roundPts:0,roundElapsed:0}});
  }
  renderMPHUD();renderMPScoreboard();
}

async function mpSrvCheckTypeAnswer(){
  if(answered||mpSrvSending)return;
  if(mpTiebreakerPlayers.length>0&&!mpTiebreakerPlayers.includes(currentUser))return;
  const input=document.getElementById('mpTypeInput');
  if(!input||!input.value.trim())return;
  const userAns=input.value.trim();
  const q=mpDbQIndex;
  mpSrvSending=true;
  input.classList.add('sending'); // instant reaction on Enter
  let res;
  try{res=await sb.rpc('mp_submit_answer',{p_lobby_id:currentLobbyId,p_user_id:currentUserId,p_q_index:q,p_choice_idx:null,p_choice_text:userAns,p_mode:lobbyMode});}
  catch(e){res={error:e};}
  mpSrvSending=false;
  input.classList.remove('sending');
  if(q!==mpShownDbQIndex||mpSrvRevealedQ===q)return;
  const data=res&&res.data;
  const hint=document.getElementById('mpTypeWrongHint');
  if(res.error||!data){
    if(hint){hint.innerHTML='<i class="ti ti-wifi-off" style="font-size:12px"></i> Connection hiccup. Press Enter again.';hint.style.display='block';}
    return;
  }
  if(data.correct&&(data.accepted||data.reason==='already_answered')){
    answered=true;answeredQIndex=qIndex;
    mpCancelBackup(mpActiveFuseBackupId);
    mpSrvLockInputs();input.classList.add('correct-input');
    if(hint)hint.style.display='none';
    currentQData._match=data.matched?{text:data.matched,alt:!!data.matched_alt}:null;
    const last=quizHistory[quizHistory.length-1];
    last.userAns=userAns;last.correct=true;if(data.matched_alt&&data.matched)last.correctAns=data.matched;
    mpSrvMine={q,correct:true,userAns};
    lastPtsEarned=data.points||0;if(typeof data.new_score==='number')score=data.new_score;
    const hpNext=lobbyMode==='potato'?(hpPeekNextPlayer()?.name||null):null;
    if(lobbyMode==='potato'){
      document.body.classList.remove('hp-my-turn');
      const h=hpHistory[hpHistory.length-1];if(h){h.userAns=userAns;h.correct=true;}
    }
    mpShowFeedback(true,data.answer_text||data.matched||userAns,userAns,null,lobbyMode==='potato'?currentUser:null,false,hpNext,true);
    mpSyncFeedbackScore(true,userAns,hpNext);
    renderMPHUD();
    return;
  }
  if(data.reason==='round_over'||data.reason==='stale_question'||data.reason==='not_playing'||data.reason==='not_in_tiebreak'||data.reason==='not_your_turn'){
    mpSrvLockInputs();return;
  }
  // Wrong: same retry feel as before, now checked by the server
  sfxWrongAttempt();
  if(rtChannel)rtChannel.send({type:'broadcast',event:'wrong_attempt',payload:{name:currentUser,attempt:userAns}});
  mpWrongAttempts[currentUser]=userAns;renderMPScoreboard();
  if(data.reason==='too_many_tries'){
    mpSrvLockInputs();
    if(hint){hint.innerHTML='<i class="ti ti-x" style="font-size:12px"></i> Out of tries for this one.';hint.style.display='block';}
    return;
  }
  const card=document.querySelector('#page-mp-quiz .q-card');
  input.classList.add('wrong-attempt');if(card)card.classList.add('shake');
  setWrongHint(hint,!!data.nudge);
  setTimeout(()=>{input.classList.remove('wrong-attempt');if(card)card.classList.remove('shake');input.value='';if(!input.disabled)input.focus();},400);
}

// Local clock ran out: lock inputs; the server's reveal (a moment later) shows the answer
function mpSrvTimeOut(){
  if(answered)return;
  answered=true;answeredQIndex=qIndex;mpSrvTimedOut=mpShownDbQIndex;
  clearInterval(timerInterval);mpCancelBackup(mpActiveFuseBackupId);
  mpSrvLockInputs();
  const hint=document.getElementById('mpTypeWrongHint');if(hint)hint.style.display='none';
  qBurstShow('cream','<img src="assets/ok/bikkuri.png" alt=""><small>TIME\'S UP</small>','mp');
  // A slow connection can leave the reveal a beat behind; make sure it is on its way
  setTimeout(()=>{if(mpSrvRevealedQ!==mpShownDbQIndex)mpSrvFetch();},1800);
}

// Host: enough flags to void the question
function mpSrvVoid(){
  if(!isHost||!currentLobbyId)return;
  sb.rpc('mp_srv_void',{p_lobby_id:currentLobbyId}).then(({data,error})=>{if(error||!data||!data.ok)console.error('mp_srv_void failed',error||data);},()=>{});
}

// ── Slow Reveal (phase 3) ─────────────────────────────────────
// The server holds the full question and one round clock: 60 ms per letter, then 10 s to
// answer, paused while someone is buzzed in. It sends the text revealed so far (plus ~1.5 s
// ahead) about once a second; this tab animates letters by that clock and draws the buzz area.
let mpSrvSr=null;            // {q, text, word, clock:{act,at,running,total}, buzzKey, lastKey, buzzEnd}

function mpSrvSrApply(st){
  if((st.phase==='question'||st.phase==='reveal')&&st.current_question&&st.q_index>mpShownDbQIndex)mpSrvSrNewRound(st);
  if(!mpSrvSr||mpSrvSr.q!==st.q_index)return;
  if(st.phase==='question'&&st.sr){
    mpSrvSrAppend(st.current_question.question||'');
    mpSrvSr.clock={act:st.sr.active_ms||0,at:Date.now(),running:!!st.sr.running,total:st.sr.total||srChars.length};
    mpSrvSr.buzzEnd=st.sr.buzz_ends_at?st.sr.buzz_ends_at-mpSrvOffset:null;
    const locked=Array.isArray(st.sr.locked)?st.sr.locked:[];
    const key=(st.sr.buzzer||'')+'|'+locked.join(',');
    srBuzzedPlayer=st.sr.buzzer||null;srLockedPlayers=locked;
    if(key!==mpSrvSr.buzzKey){
      mpSrvSr.buzzKey=key;
      if(srBuzzedPlayer)document.getElementById('mpQCardFeedback').style.display='none';
      srRenderBuzzArea();
    }
    const last=st.sr.last;const lastKey=last?st.sr.ev+':'+last.name:'';
    if(last&&lastKey!==mpSrvSr.lastKey){
      mpSrvSr.lastKey=lastKey;
      if(last.name===currentUser)sfxWrong();
      srShowFeedback(false,last.name,null,last.answer,!!last.timed_out);
    }
  }
  if(st.phase==='reveal'&&st.revealed&&mpSrvRevealedQ!==st.q_index)mpSrvSrReveal(st);
  else if(st.phase==='reveal'&&st.revealed&&st.revealed.voided&&mpSrvVoidedQ!==st.q_index)mpSrvShowVoid(st);
}

function mpSrvSrNewRound(st){
  srClearReveal();
  mpResetRoundState({qIndex:st.q_index-1,hpActiveIdx:0,mpTiebreakerPlayers:[]});
  mpDbQIndex=st.q_index;mpShownDbQIndex=st.q_index;
  currentQData=Object.assign({},st.current_question);
  answered=false;srRoundActive=st.phase==='question';
  document.getElementById('mpQCardFeedback').style.display='none';
  const rw=document.getElementById('mpReportWrap');if(rw)rw.style.display='none';
  const an=document.getElementById('mpAutoNext');if(an)an.textContent='';
  const card=document.querySelector('#page-mp-quiz .q-card');if(card)card.classList.remove('answered');
  document.getElementById('mpQLoading').style.display='none';
  const textEl=document.getElementById('mpQuestionText');
  textEl.style.display='block';
  textEl.innerHTML=spoilerTagHTML(currentQData)+'<span id="mpSrvSrText"></span>';
  mpRailTick(100,null);
  mpSrvSr={q:st.q_index,text:'',word:null,clock:{act:0,at:Date.now(),running:false,total:0},buzzKey:null,lastKey:'',buzzEnd:null};
  srChars=[];srCharIndex=0;
  srRenderBuzzArea();
  clearInterval(srRevealInterval);
  srRevealInterval=setInterval(mpSrvSrFrame,30);
}

// Add newly received letters as hidden spans (words stay together when the line wraps)
function mpSrvSrAppend(p){
  const s=mpSrvSr;if(!s||typeof p!=='string'||p.length<=s.text.length||!p.startsWith(s.text))return;
  const box=document.getElementById('mpSrvSrText');if(!box)return;
  for(const ch of p.slice(s.text.length)){
    if(/\s/.test(ch)){s.word=null;box.appendChild(document.createTextNode(' '));continue;}
    if(!s.word){s.word=document.createElement('span');s.word.className='sr-word-wrap';box.appendChild(s.word);}
    const span=document.createElement('span');span.className='sr-char';span.id='src'+srChars.length;span.textContent=ch;
    s.word.appendChild(span);srChars.push(ch);
  }
  s.text=p;
}

function mpSrvSrFrame(){
  const s=mpSrvSr;if(!s)return;
  const c=s.clock;const act=c.running?c.act+(Date.now()-c.at):c.act;
  const want=Math.min(srChars.length,Math.floor(act/60));
  while(srCharIndex<want){const el=document.getElementById('src'+srCharIndex);if(el)el.classList.add('visible');srCharIndex++;}
  const revealMs=(c.total||0)*60;
  if(c.total&&act>=revealMs){
    const left=Math.max(0,10000-(act-revealMs));
    mpRailTick(left/100,left/1000);
  }
  if(s.buzzEnd&&srBuzzedPlayer===currentUser){
    const el=document.getElementById('srCountdownDisplay');
    if(el){const t=Math.max(0,Math.ceil((s.buzzEnd-Date.now())/1000));if(el.textContent!==String(t))el.textContent=t;}
  }
}

function mpSrvSrReveal(st){
  const rv=st.revealed;
  mpSrvRevealedQ=st.q_index;
  clearInterval(srRevealInterval);srRevealInterval=null;
  clearInterval(srBuzzCountdown);srBuzzCountdown=null;
  srRoundActive=false;srBuzzedPlayer=null;answered=true;
  if(currentQData){
    currentQData.question=st.current_question&&st.current_question.question||currentQData.question;
    currentQData.answer=rv.answer_text;
    currentQData.alt_answers=Array.isArray(rv.alt_texts)?rv.alt_texts:[];
  }
  const win=rv.sr_win;
  if(win&&win.name){
    currentQData._match=win.matched?{text:win.matched,alt:!!win.alt}:null;
    const grid=document.getElementById('mpAnswersGrid');if(grid){grid.innerHTML='';grid.style.cssText='';}
    if(win.name===currentUser)sfxCorrect();
    srShowFeedback(true,win.name,rv.answer_text,win.answer,false,win.ratio||0);
  } else {
    srRoundEnd(null,rv.answer_text,true);
  }
  if(rv.voided)mpSrvShowVoid(st);
  else mpSrvNextLabel(st,!!rv.last);
}

function mpSrvSrBuzz(){
  if(!srRoundActive||srBuzzedPlayer||srLockedPlayers.includes(currentUser)||!currentLobbyId)return;
  const btn=document.getElementById('srBuzzBtn');if(btn){btn.classList.add('sent');btn.disabled=true;}
  sb.rpc('mp_sr_buzz',{p_lobby_id:currentLobbyId,p_q_index:mpShownDbQIndex}).then(({data,error})=>{
    // Someone else got there first (or the round ended): the server's state redraws the button
    if(error||!data||!data.ok){const b=document.getElementById('srBuzzBtn');if(b){b.classList.remove('sent');b.disabled=srLockedPlayers.includes(currentUser);}}
  },()=>{const b=document.getElementById('srBuzzBtn');if(b){b.classList.remove('sent');b.disabled=false;}});
}

function mpSrvSrAnswer(){
  if(srBuzzedPlayer!==currentUser||mpSrvSending)return;
  const input=document.getElementById('mpTypeInput');
  const userAns=input?input.value.trim():'';
  if(!userAns)return;
  mpSrvSending=true;
  input.classList.add('sending');input.disabled=true;
  const btn=document.getElementById('mpTypeSubmitBtn');if(btn)btn.disabled=true;
  sb.rpc('mp_sr_answer',{p_lobby_id:currentLobbyId,p_q_index:mpShownDbQIndex,p_text:userAns}).then(({data,error})=>{
    mpSrvSending=false;
    // The verdict arrives for everyone as srv_state; only a failed call needs handling here
    if(error||!data){input.classList.remove('sending');input.disabled=false;if(btn)btn.disabled=false;}
  },()=>{mpSrvSending=false;input.classList.remove('sending');input.disabled=false;if(btn)btn.disabled=false;});
}

// ── Hot Potato (phase 4) ──────────────────────────────────────
// The server passes the potato, keeps the secret fuse and takes the life when it blows.
// rv.hp = {holder, correct, next}: who held it, whether they got it, who holds it next.
function mpSrvHpReveal(st,rv,mine,last){
  const h=rv.hp,isMe=h.holder===currentUser,ans=rv.answer_text;
  answered=true;
  // Recap row for this turn, on every tab (the holder's own typed answer is kept when we have it)
  const hl=hpHistory[hpHistory.length-1];
  if(hl){hl.correctAns=ans;if(h.correct){hl.correct=true;if(!hl.userAns)hl.userAns=ans;}else{hl.userAns='(timed out)';hl.correct=false;}}
  if(isMe&&last&&!h.correct){last.userAns='(timed out)';last.correct=false;}
  document.body.classList.remove('hp-my-turn');
  if(h.correct){
    if(isMe&&mine&&mine.correct)mpSrvRenderAnswer(ans); // feedback already showed when they answered
    else mpShowFeedback(true,ans,null,null,h.holder,true,h.next||null);
  } else {
    // Boom: red flash and shake for everyone, then the answer
    const vig=document.getElementById('hpMissVignette');
    if(vig){vig.classList.remove('active');void vig.offsetWidth;vig.classList.add('active');setTimeout(()=>vig.classList.remove('active'),460);}
    const card=document.querySelector('#page-mp-quiz .q-card');
    if(card){card.classList.add('shake');setTimeout(()=>card.classList.remove('shake'),420);}
    if(!isMe)sfxWrong();
    // A player who left still takes their turns: the potato blows at once and costs them a life
    const title=h.away?h.holder+' is away. The potato exploded!':isMe?"Boom! Time's up!":h.holder+"'s potato exploded!";
    mpShowFeedback(false,ans,'(timed out)',title,h.holder,true,h.next||null);
  }
  if(rv.voided)mpSrvShowVoid(st);
  else mpSrvNextLabel(st,!!rv.last);
  if(isHost)lobbyPlayers.forEach(p=>{mpRollingWindowRecord(p.name,mpFlagsThisQuestion.has(p.name)?'flagged':'null');});
}
