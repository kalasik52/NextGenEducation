const $ = (s, root=document) => root.querySelector(s);
const $$ = (s, root=document) => [...root.querySelectorAll(s)];
function revealAll() {
  document.querySelectorAll('.reveal').forEach((el) => el.classList.add('visible'));
}
revealAll();
const menuToggle = $('#menuToggle');
const nav = $('#nav');
menuToggle?.addEventListener('click', () => {
  const open = nav.classList.toggle('open');
  menuToggle.setAttribute('aria-expanded', String(open));
});
$$('#nav a').forEach(a => a.addEventListener('click', () => {
  nav?.classList.remove('open');
  menuToggle?.setAttribute('aria-expanded', 'false');
}));
const observer = new IntersectionObserver(entries => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      entry.target.classList.add('visible');
      observer.unobserve(entry.target);
    }
  });
}, {threshold: .12});
$$('.reveal').forEach(el => observer.observe(el));
const progress = $('#progress');
if (progress) window.addEventListener('scroll', () => {
  const max = document.documentElement.scrollHeight - innerHeight;
  progress.style.width = `${max > 0 ? (scrollY / max) * 100 : 0}%`;
}, {passive:true});
const yearNode = $('#year');
if (yearNode) yearNode.textContent = new Date().getFullYear();

const track = $('#reviewsTrack');
$('#nextReview')?.addEventListener('click', () => track?.scrollBy({left: track.clientWidth * .78, behavior:'smooth'}));
$('#prevReview')?.addEventListener('click', () => track?.scrollBy({left: -track.clientWidth * .78, behavior:'smooth'}));

// Interactive subject cards give a small visual response on keyboard and pointer.
$$('.subject-card').forEach(card => {
  card.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      card.classList.toggle('selected');
      card.style.outline = card.classList.contains('selected') ? '2px solid #8b70e9' : 'none';
    }
  });
});

// Details elements provide accessible, native accordion interaction.


// Interactive quick-practice panel
const tryQuestions = {
  math: {q:'Сколько будет 7 × 8?',answers:['54','56','64'],correct:1,explain:'Верно! 7 × 8 = 56.'},
  english: {q:'Как переводится “apple”?',answers:['Яблоко','Апельсин','Груша'],correct:0,explain:'Правильно! Apple — яблоко.'},
  russian: {q:'В каком слове пишется одна Н?',answers:['интересный','стеклянный','длинный'],correct:0,explain:'Да! «Интересный» пишется с одной Н.'}
};
const tryTabs = $$('.try-tab');
const tryQuestion = $('#tryQuestion');
const tryAnswers = $('#tryAnswers');
const tryFeedback = $('#tryFeedback');
function renderTryQuestion(subject){
  const q = tryQuestions[subject];
  if (!q || !tryQuestion || !tryAnswers || !tryFeedback) return;
  tryQuestion.textContent=q.q;
  tryAnswers.innerHTML=q.answers.map((answer,i)=>`<button type="button" data-answer="${i===q.correct?'correct':'wrong'}">${answer}</button>`).join('');
  tryFeedback.textContent='Выберите ответ, чтобы проверить себя.';
  tryTabs.forEach(tab=>tab.classList.toggle('active',tab.dataset.try===subject));
}
tryTabs.forEach(tab=>tab.addEventListener('click',()=>renderTryQuestion(tab.dataset.try)));
tryAnswers?.addEventListener('click',e=>{
  const button=e.target.closest('button[data-answer]');
  if(!button)return;
  tryAnswers.querySelectorAll('button').forEach(b=>b.disabled=true);
  button.classList.add(button.dataset.answer==='correct'?'correct-choice':'wrong-choice');
  const current=tryTabs.find(t=>t.classList.contains('active')).dataset.try;
  tryFeedback.textContent=button.dataset.answer==='correct'?tryQuestions[current].explain:'Не совсем! Попробуйте ещё раз на следующем вопросе.';
});
revealAll();
window.setTimeout(revealAll, 400);
