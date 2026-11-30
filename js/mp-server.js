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
  return lobbyMode==='race'||lobbyMode==='classic'||lobbyMode==='survival';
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
    q_cap:lobbyMode==='survival'?survivalQuestionLimit:selectedQuestionLimit,race_target:mpRaceTarget};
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
  if(typeof st.now==='number')mpSrvOffset=st.now-Date.now();
  // Never step backwards: an older message arriving late is ignored
  if(mpSrvLast&&st.q_index<mpSrvLast.q_index)return;
  if(mpSrvLast&&st.q_index===mpSrvLast.q_index&&mpSrvPhaseRank(st.phase)<mpSrvPhaseRank(mpSrvLast.phase))return;
  mpSrvLast=st;
  if(st.cfg){
    if(st.cfg.race_target)mpRaceTarget=st.cfg.race_target;
    if(st.cfg.q_cap){if(lobbyMode==='survival')survivalQuestionLimit=st.cfg.q_cap;else selectedQuestionLimit=st.cfg.q_cap;}
  }
  mpSrvSyncPlayers(st.players);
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
  mpResetRoundState({qIndex:st.q_index-1,hpActiveIdx:0,mpTiebreakerPlayers:Array.isArray(st.tiebreak_names)?st.tiebreak_names:[]});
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
  mpShowQuestion(currentQData,null);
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
    mpShowFeedback(true,data.answer_text||data.matched||userAns,userAns,null,null,false,null,true);
    mpSyncFeedbackScore(true,userAns);
    renderMPHUD();
    return;
  }
  if(data.reason==='round_over'||data.reason==='stale_question'||data.reason==='not_playing'||data.reason==='not_in_tiebreak'){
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
