import {Overlay} from '../src/ui/overlay';
import {DEFAULT_SETTINGS} from '../src/engine/settings';
const host=document.createElement('main');document.body.append(host);
let changed=0,resumed=0,restarts=0,switched=0;
const overlay=new Overlay(host,{start(){},resume(){resumed++},restart(){restarts++},settingsChanged(){changed++},exportJSON(){},exportCSV(){},selectMap(){switched++}},{...DEFAULT_SETTINGS,strictMode:true});
const click=(a:string)=>{const b=host.querySelector<HTMLButtonElement>('[data-action="'+a+'"]');if(!b)throw Error('Missing '+a);b.click()};
try{
 overlay.setMaps([{id:'classic',name:'测试轨道',difficulty:'测试',description:'',accent:'#fff'}],'classic');
 overlay.showPause(); click('options');
 if(host.querySelector('.ps-overlay')?.getAttribute('data-view')!=='settings')throw Error('Pause did not open preferences');
 click('opt-reset');click('opt-cancel-reset');if(changed!==0)throw Error('Reset changed before confirmation');
 click('opt-back');
 if(host.querySelector('.ps-overlay')?.getAttribute('data-view')!=='pause'||document.activeElement?.getAttribute('data-action')!=='options')throw Error('Did not restore pause/focus');
 if(restarts||resumed||switched)throw Error('Visiting settings changed the race');
 click('resume');if(resumed!==1)throw Error('Explicit resume not delivered');
 document.documentElement.dataset.result='PASS';
}catch(e){document.documentElement.dataset.result='FAIL:'+String(e)}
