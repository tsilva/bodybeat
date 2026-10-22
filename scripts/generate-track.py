"""Deterministic original development music; no Suno or runtime generation."""
import math, wave, array, random, hashlib, json
from pathlib import Path
out=Path(__file__).resolve().parent.parent/'public/content/neon-pulse'
out.mkdir(parents=True,exist_ok=True)
sr=22050; duration=72; samples=array.array('f',[0])*(sr*duration); rng=random.Random(27)
def mix(start,length,fn,volume):
    offset=int(start*sr)
    for i in range(min(int(length*sr),len(samples)-offset)):
        t=i/sr; samples[offset+i]+=fn(t)*volume
notes=[55,55,65.406,73.416,55,82.407,65.406,73.416]
for beat in range(144):
    t=beat*.5; energy=.5 if t<4 or t>=68 else .7 if t<16 or 48<=t<56 else 1
    mix(t,.3,lambda s:math.sin(2*math.pi*(48*s+9*(1-math.exp(-s*34))))*math.exp(-s*16),.4*energy)
    if beat%2:
        noise=[rng.uniform(-1,1) for _ in range(int(.16*sr)+1)]
        mix(t,.16,lambda s:noise[min(len(noise)-1,int(s*sr))]*math.exp(-s*33),.14*energy)
    for sub in (0,.25):
        mix(t+sub,.045,lambda s:rng.uniform(-1,1)*math.exp(-s*105),.045*energy)
    freq=notes[(beat//4)%8]
    mix(t+.04,.38,lambda s,f=freq:(math.sin(2*math.pi*f*s)+.25*math.sin(4*math.pi*f*s))*math.exp(-s*7),.2*energy)
    if 4<=t<68:
        f=freq*([4,6,8,6][beat%4])
        mix(t+.25,.4,lambda s,f=f:(math.sin(2*math.pi*f*s)+.2*math.sin(4*math.pi*f*s))*math.exp(-s*10),.085*energy)
for bar in range(18):
    f=notes[(bar//2)%8]*2
    mix(bar*4,4,lambda s,f=f:(math.sin(2*math.pi*f*s)+math.sin(2*math.pi*f*1.5*s))*.5*math.sin(math.pi*s/4)**2,.075)
pcm=array.array('h',(int(math.tanh(s)*26000*min(1,i/sr/1.5,(duration-i/sr)/2)) for i,s in enumerate(samples)))
with wave.open(str(out/'neon-pulse.wav'),'wb') as w:w.setnchannels(1);w.setsampwidth(2);w.setframerate(sr);w.writeframes(pcm.tobytes())
fingerprint=hashlib.sha256((out/'neon-pulse.wav').read_bytes()).hexdigest()
manifest={'schemaVersion':1,'id':'neon-pulse','title':'Neon Pulse','artist':'Bodybeat Studio · instrumental demo','version':'4.0.0','duration':duration,'bpm':120,'audio':'neon-pulse.wav','audioSha256':fingerprint,'artwork':'cover.png','demo':True,'maps':{'easy':'easy.json','normal':'normal.json'},'sections':[{'time':t,'name':n} for t,n in [(0,'Arrival'),(4,'Find your rhythm'),(16,'Build'),(32,'The drop'),(48,'Breathe'),(56,'One more time'),(68,'Afterglow')]]}
(out/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
for difficulty in ['easy','normal']:
    events=[]
    def event(t,mechanic,**kwargs):events.append({'id':f'{difficulty}-{len(events)+1:03}','time':t,'mechanic':mechanic,**kwargs})
    counts={'left':0,'right':0}
    def next_direction(arm):
        # Each hand repeats sideways / down / sideways / up at a comfortable pace.
        step=counts[arm]%4; counts[arm]+=1
        inward=1 if arm=='left' else -1
        return [[inward,0],[0,-1],[-inward,0],[0,1]][step]
    for phrase in range(8):
        start=4.5+phrase*8
        offsets=[0,1,2,3,4,5,6] if difficulty=='easy' else [i*.5 for i in range(13)]
        for i,offset in enumerate(offsets):
            arm='left' if i%2==0 else 'right'
            direction=next_direction(arm)
            if difficulty=='normal' and direction[0] and phrase%2:direction[1]=.4 if phrase%4==1 else -.4
            event(start+offset,'sweep',arm=arm,target={'x':-.38 if arm=='left' else .38,'y':[.18,.28,.08][(i//2)%3] if difficulty=='easy' else [.12,.34,.22,.4][(i//2)%4],'radius':.27 if difficulty=='easy' else .23},direction=direction)
            if difficulty=='normal' and i==12:
                event(start+offset,'sweep',arm='right',target={'x':.38,'y':.22,'radius':.23},direction=next_direction('right'))
    events.sort(key=lambda e:e['time'])
    package={k:manifest[k] for k in ['schemaVersion','audioSha256']};package.update(trackId=manifest['id'],trackVersion=manifest['version'],difficulty=difficulty,controlMode="sabers-v1",events=events)
    (out/f'{difficulty}.json').write_text(json.dumps(package,indent=2)+'\n')
print(f'Generated {duration}s deterministic demo, SHA-256 {fingerprint}, Easy/Normal maps.')
