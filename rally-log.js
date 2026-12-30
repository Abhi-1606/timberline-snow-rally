// Errors the game expects and recovers from (storage switched off, a refused fullscreen request, speech
// that cannot be cancelled) are reported while developing and kept quiet for players.
// Development means a local server, a file opened from disk with ?dev, or ?dev on any address.
window.rallyLog=(()=>{
  let development=false;
  try{
    const {hostname,search,protocol}=location;
    development=/(^|[?&])dev(=1|&|$)/.test(search)||protocol!=='file:'&&/^(localhost|127\.0\.0\.1|\[::1\])$/.test(hostname);
  }catch{/* No location in workers and tests. */}
  const seen=new Set();
  function quiet(where,error){
    if(!development)return;
    const key=where+':'+(error?.message??error);
    if(seen.has(key))return;
    seen.add(key);
    console.warn('Timberline ('+where+'):',error?.message??error);
  }
  return {quiet,get development(){return development;}};
})();
