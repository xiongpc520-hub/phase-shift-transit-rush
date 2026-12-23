// Real-time original station skies; unlit backgrounds never alter collision or phase material contrast.
const prelude=`
varying vec3 vDir;
float dialNoise(vec2 c){ return fract(sin(dot(c,vec2(127.1,311.7)))*4375.5453); }
void main(){
 vec3 d=normalize(vDir);
 float h=d.y,above=smoothstep(-.03,.64,h);
 vec2 sphere=vec2(atan(d.x,-d.z),asin(clamp(d.y,-1.,1.)));
 vec2 cell=sphere*vec2(92.,75.);
 float star=(1.-smoothstep(.015,.095,length(fract(cell)-.5)))*step(.967,dialNoise(floor(cell)))*above;
`;
const end=`
 gl_FragColor=vec4(sky,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
export const ARCHIVE_SKY=prelude+`
 vec3 sky=mix(vec3(.118,.159,.197),vec3(.014,.032,.069),above);
 sky=mix(sky,vec3(.039,.061,.092),smoothstep(-.02,.49,-h));
 vec3 zenith=normalize(vec3(.28,.31,-.94));float r=length(d-zenith),aa=max(fwidth(r),.0004);
 float disc=1.-smoothstep(.044-aa,.044+aa,r);
 float eclipse=1.-smoothstep(.043-aa,.043+aa,length(d-normalize(zenith+vec3(.019,.008,0.))));
 sky+=pow(max(dot(d,zenith),0.),32.)*vec3(.068,.100,.111);
 sky=mix(sky,vec3(.70,.73,.66),disc*(1.-.89*eclipse));
 float rim=1.-smoothstep(aa,aa+.001,abs(r-.084));sky+=vec3(.107,.098,.072)*rim;
 float veil=.5+.5*sin(sphere.x*7.+h*21.+.8*sin(sphere.x*9.));sky+=vec3(.008,.015,.013)*veil*max(0.,1.-abs(h)*2.);
 sky+=star*vec3(.27,.32,.38);`+end;
export const SPIRE_SKY=prelude+`
 vec3 sky=mix(vec3(.178,.084,.102),vec3(.025,.016,.048),above);
 sky=mix(sky,vec3(.054,.030,.060),smoothstep(-.02,.4,-h));
 // Leave the actual eclipse disc to the map's physical ring sculpture; only a lenticular corona here.
 float loom=pow(max(dot(d,normalize(vec3(0.,.23,-1.))),0.),25.);
 sky+=loom*vec3(.101,.040,.024);
 float veil=.5+.5*sin(sphere.x*5.-h*31.+.85*sin(sphere.x*8.+h*4.));
 sky+=veil*vec3(.017,.006,.015)*smoothstep(-.09,.15,h)*(1.-smoothstep(.25,.67,h));
 sky+=star*vec3(.33,.21,.22);`+end;
