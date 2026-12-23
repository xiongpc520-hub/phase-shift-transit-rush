export interface Vec3 {x:number;y:number;z:number}
export type PhaseLayer=1|2|4;
export type ActivePhase=2|4;
export type MoveState='grounded'|'airborne'|'wallrun_left'|'wallrun_right'|'slide';
export interface BoxCollider {kind:'box';id:string;layer:PhaseLayer;center:Vec3;halfExtents:Vec3;yaw:number;wallRunnable?:boolean;isBarrier?:boolean;sector:number}
export interface RampCollider {kind:'ramp';id:string;layer:PhaseLayer;minX:number;maxX:number;minZ:number;maxZ:number;baseY:number;topY:number;highEdge:'-z'|'+z'|'-x'|'+x';sector:number}
export type Collider=BoxCollider|RampCollider;
export interface BoostPad {id:string;center:Vec3;halfExtents:Vec3;direction:Vec3;speed:number;sector:number}
export interface Checkpoint {id:string;center:Vec3;halfExtents:Vec3;respawn:Vec3;phase:ActivePhase;yaw:number;sector:number}
export interface GoalGate {center:Vec3;halfExtents:Vec3;sector:number}
export interface ReachabilityLink {id:string;from:Vec3;to:Vec3;speed:number;kind:'jump'|'wallrun'|'walk';note?:string}
export interface SectorInfo {id:number;name:string;startZ:number;endZ:number}
export interface LevelData {id:string;name:string;spawn:Vec3;spawnPhase:ActivePhase;colliders:Collider[];boostPads:BoostPad[];checkpoints:Checkpoint[];goal:GoalGate;sectors:SectorInfo[];fallY:number;reachabilityLinks:ReachabilityLink[]}
export interface InputSnapshot {forward:number;right:number;yaw:number;pitch:number;jumpPressed:boolean;jumpHeld:boolean;slideHeld:boolean;phasePressed:boolean;sprintHeld?:boolean;fireHeld?:boolean;firePressed?:boolean}
export interface PlayerState {feetPos:Vec3;vel:Vec3;height:number;eyeHeight:number;state:MoveState;activePhase:ActivePhase;onGround:boolean;coyoteTimer:number;jumpBufferTimer:number;bhopTimer:number;slideBoostCooldown:number;wallRunTimer:number;wallNormal:Vec3;wallRollDeg:number;sector:number;speed:number;wallColliderId:string|null;wallReattachId:string|null;wallReattachTimer:number;groundNormal:Vec3;phaseCooldown:number}
export interface OverlapResult {collided:boolean;maxDepth:number;pushVec:Vec3;colliderId:string|null}
export type GameEventType='jump'|'wall_attach'|'wall_jump'|'slide_start'|'phase_shift'|'boost'|'collapse'|'fall'|'checkpoint'|'finish'|'shoot'|'slash'|'ability';
export interface TelemetryEvent {time:number;type:GameEventType;pos:Vec3;vel:Vec3;speed:number;phase:ActivePhase;sector:number;state:MoveState;detail?:string}
export interface GhostFrame {time:number;pos:Vec3;yaw:number;pitch:number;phase:ActivePhase;height:number;speed:number}
export interface ReachabilityReportItem {id:string;kind:ReachabilityLink['kind'];distance:number;heightDelta:number;maxDistance:number;margin:number;reachable:boolean;note?:string}
export interface GameSettings {postFx:boolean;cameraMotion:boolean;strictMode:boolean;muted:boolean;volume:number;sensitivity:number;quality:'performance'|'balanced'|'high'|'custom';renderScale:.65|.8|1;antiAlias:'off'|'fxaa'|'msaa';shadows:'off'|'low'|'high';drawDistance:120|240|480;fov:number;frameLimit:0|30|60|120;invertY:boolean;ambience:number;hudScale:number}
export interface SplitTime {sector:number;time:number}
export interface HudData {speed:number;time:number;phase:ActivePhase;sector:number;state:MoveState;fps:number;vel:Vec3;coyoteTimer:number;jumpBufferTimer:number;debug:boolean;traceVisible:boolean;sprinting?:boolean;sectorCount?:number;checkpointLabel:string;bestTime:number|null}
export interface FinishData {time:number;newPB:boolean;splits:SplitTime[];bestTime:number|null;mode?:'practice'|'standard';previousBest?:number|null;previousSplits?:SplitTime[];deaths?:number}
export interface OverlayActions {start:()=>void;resume:()=>void;restart:()=>void;settingsChanged:(settings:GameSettings)=>void;exportJSON:()=>void;exportCSV:()=>void;selectMap?:(id:string)=>void}
