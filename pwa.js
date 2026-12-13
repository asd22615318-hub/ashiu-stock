(() => {
  const notice = document.createElement('div');
  notice.setAttribute('role','status');
  notice.style.cssText='position:sticky;top:0;z-index:1000;background:#8b4513;color:white;padding:10px;text-align:center';
  notice.textContent='目前離線，顯示的可能是上次載入的資料，請核對行情日期。';
  notice.hidden=true;
  document.body.prepend(notice);
  const update=()=>{notice.hidden=navigator.onLine;};
  window.addEventListener('online',update);
  window.addEventListener('offline',update);
  update();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(console.warn);
})();