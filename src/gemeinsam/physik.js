// Jolt: Bäume, die fallen, und Balken, die rollen. Läuft beim Gastgeber (Server, beim Testen mit ?zwei im Browser).
// Personen sind nicht dabei, sonst schieben sie die Balken weg, die sie packen wollen. Wen ein Baum trifft, rechnet welt.js.
import { PUNKTE, WEITE } from './gelaende.js';
const FEST = 0, BEWEGT = 1;

export class Physik {
  constructor(J, gel) {
    this.J = J; this.koerper = new Map();
    const s = new J.JoltSettings(), paar = new J.ObjectLayerPairFilterTable(2); paar.EnableCollision(FEST, BEWEGT); paar.EnableCollision(BEWEGT, BEWEGT);
    const b0 = new J.BroadPhaseLayer(0), b1 = new J.BroadPhaseLayer(1), bp = new J.BroadPhaseLayerInterfaceTable(2, 2); bp.MapObjectToBroadPhaseLayer(FEST, b0); bp.MapObjectToBroadPhaseLayer(BEWEGT, b1); J.destroy(b0); J.destroy(b1);
    s.mMaxBodies = 1024; s.mObjectLayerPairFilter = paar; s.mBroadPhaseLayerInterface = bp; s.mObjectVsBroadPhaseLayerFilter = new J.ObjectVsBroadPhaseLayerFilterTable(bp, 2, paar, 2);
    this.jolt = new J.JoltInterface(s); J.destroy(s); this.bi = this.jolt.GetPhysicsSystem().GetBodyInterface();
    this.v = new J.RVec3(0, 0, 0); this.v2 = new J.Vec3(0, 0, 0); this.v3 = new J.Vec3(0, 0, 0); this.q = new J.Quat(0, 0, 0, 1);
    // Boden
    const h = new J.HeightFieldShapeSettings(), st = WEITE / (PUNKTE - 1); h.mOffset.Set(-WEITE / 2, 0, -WEITE / 2); h.mScale.Set(st, 1, st); h.mSampleCount = PUNKTE; h.mHeightSamples.resize(PUNKTE * PUNKTE);
    new Float32Array(J.HEAPF32.buffer, J.getPointer(h.mHeightSamples.data()), PUNKTE * PUNKTE).set(gel.hoehen);
    const erg = h.Create(); if (erg.HasError()) throw new Error('Gelände: ' + erg.GetError().c_str()); this.neu('boden', erg.Get(), [0, 0, 0], null, 'fest', 0.9); J.destroy(h);
    for (const [i, f] of gel.felsen.entries()) this.neu('fels' + i, new J.SphereShape(f.r), [f.x, gel.hoehe(f.x, f.z) + f.h - f.r, f.z], null, 'fest', 0.8);
    for (const b of gel.baeume) this.neu(b.id, new J.CylinderShape(b.h / 2, b.r, 0.03), [b.x, gel.hoehe(b.x, b.z) + b.h / 2, b.z], null, 'fest', 0.5);
  }
  neu(id, form, [x, y, z], q, art = 'frei', reibung = 0.8) {
    const J = this.J; this.v.Set(x, y, z); if (q) this.q.Set(...q); else this.q.Set(0, 0, 0, 1);
    const c = new J.BodyCreationSettings(form, this.v, this.q, art === 'fest' ? J.EMotionType_Static : J.EMotionType_Dynamic, art === 'fest' ? FEST : BEWEGT);
    c.mFriction = reibung; c.mRestitution = 0.05; c.mLinearDamping = 0.1; c.mAngularDamping = 0.35; if (art === 'frei') c.mMotionQuality = J.EMotionQuality_LinearCast;
    const b = this.bi.CreateBody(c); this.bi.AddBody(b.GetID(), J.EActivation_Activate); J.destroy(c); this.koerper.set(id, b);
  }
  stamm(id, l, r, ort, q) { this.neu(id, new this.J.CylinderShape(l / 2, r, 0.03), ort, q); }
  /** Bremst das Rollen, damit ein gefällter Stamm bald ruhig liegt */
  bremse(id, wie) { this.koerper.get(id).GetMotionProperties().SetAngularDamping(wie); }
  hat(id) { return this.koerper.has(id); }
  weg(id) { const b = this.koerper.get(id); if (!b) return; this.koerper.delete(id); const i = b.GetID(); this.bi.RemoveBody(i); this.bi.DestroyBody(i); }
  schwung(id, [x, y, z], [a, b, c]) { this.v2.Set(x, y, z); this.v3.Set(a, b, c); this.bi.SetLinearAndAngularVelocity(this.koerper.get(id).GetID(), this.v2, this.v3); }
  fuehre(id, [x, y, z], q, dt) { this.v.Set(x, y, z); this.q.Set(...q); this.bi.MoveKinematic(this.koerper.get(id).GetID(), this.v, this.q, dt); }
  getragen(id, ja) { const J = this.J; this.bi.SetMotionType(this.koerper.get(id).GetID(), ja ? J.EMotionType_Kinematic : J.EMotionType_Dynamic, J.EActivation_Activate); }
  wach(id) { return this.koerper.get(id).IsActive(); }
  tempo(id) { const v = this.koerper.get(id).GetLinearVelocity(); return Math.hypot(v.GetX(), v.GetY(), v.GetZ()); }
  lage(id) { const b = this.koerper.get(id), p = b.GetPosition(), x = p.GetX(), y = p.GetY(), z = p.GetZ(), q = b.GetRotation(); return [x, y, z, q.GetX(), q.GetY(), q.GetZ(), q.GetW()]; }
  schritt(dt) { this.jolt.Step(dt, 1); }
  ende() { for (const id of [...this.koerper.keys()]) this.weg(id); this.J.destroy(this.jolt); }
}
/** Dreht die Achse eines Stamms (senkrecht) in die Richtung d */
export function richte([x, y, z]) { const l = Math.hypot(x, y, z) || 1, a = z / l, b = 0, c = -x / l, w = 1 + y / l, n = Math.hypot(a, b, c, w); return n < 1e-6 ? [1, 0, 0, 0] : [a / n, b, c / n, w / n]; }
export function achse([x, y, z, w]) { return [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)]; }
