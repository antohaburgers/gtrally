import {clamp} from './sim.js';

// Dynamic origin and pointer ownership adapted from DerevnyaRally
// qol-controls.js and controls.js at d6637e7.
export function bindTouchControls(root, enabled){
  const wheel=root.querySelector('#steering-zone');
  const circle=root.querySelector('#steering-circle');
  const knob=root.querySelector('#steering-knob');
  const pointers=new Map();
  const values={steer:0,gas:0,brake:0,hand:0};

  function end(id){
    const held=pointers.get(id);
    if(!held) return;
    pointers.delete(id);
    values[held.control]=0;
    delete held.element.dataset.held;
    if(held.control==='steer') circle.hidden=true;
    if(held.control==='gas') held.element.style.removeProperty('--pedal');
    try{held.element.releasePointerCapture(id);}catch{ /* Capture may already be gone. */ }
  }

  function move(event){
    const held=pointers.get(event.pointerId);
    if(!held) return;
    if(event.pointerType==='mouse' && event.buttons===0){
      end(event.pointerId);
      return;
    }
    const {control,element,rect}=held;
    if(control==='steer'){
      const delta=(event.clientX-held.origin)/held.radius;
      const travel=clamp((Math.abs(delta)-.035)/.965,0,1);
      values.steer=Math.sign(delta)*travel;
      knob.style.transform=`translateX(${values.steer*26}px)`;
    }else if(control==='gas'){
      const travel=clamp((rect.bottom-event.clientY)/(rect.height*.74),0,1);
      values.gas=.20+.80*travel;
      element.style.setProperty('--pedal',String(values.gas));
    }else values[control]=1;
    event.preventDefault();
  }

  for(const element of [wheel,...root.querySelectorAll('[data-control]')]){
    element.addEventListener('pointerdown',event=>{
      const control=element===wheel?'steer':element.dataset.control;
      if(!enabled()||event.button!==0||[...pointers.values()].some(entry=>entry.control===control)) return;
      const rect=element.getBoundingClientRect();
      pointers.set(event.pointerId,{control,element,rect,origin:event.clientX,radius:clamp(innerWidth*.09,60,85)});
      element.dataset.held='';
      if(control==='steer'){
        circle.style.left=`${event.clientX}px`;
        circle.style.top=`${event.clientY}px`;
        circle.hidden=false;
      }
      try{element.setPointerCapture(event.pointerId);}catch{ /* Document listeners are the fallback. */ }
      move(event);
    });
    element.addEventListener('lostpointercapture',event=>end(event.pointerId));
    element.addEventListener('contextmenu',event=>event.preventDefault());
  }

  const reset=()=>{for(const id of pointers.keys()) end(id);};
  document.addEventListener('pointermove',move,{passive:false});
  for(const type of ['pointerup','pointercancel']){
    document.addEventListener(type,event=>end(event.pointerId));
  }
  window.addEventListener('blur',reset);
  window.addEventListener('pagehide',reset);
  document.addEventListener('visibilitychange',reset);
  return {values,reset};
}
