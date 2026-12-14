import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, View, Text, ScrollView, StyleSheet, Vibration, Platform } from "react-native";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { useKeepAwake } from "expo-keep-awake";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fetchAllRecipesWithCategories } from "../util/database";
import { useToast } from "../components/UI/kit";
import { track } from "../util/telemetry";
import { EVENTS } from "../constants/telemetryEvents";
import StepText from "../components/StepText";
import PrepList, { PrepPlanRow, PrepTag } from "../components/PrepList";
import { applyPrep, buildPrepList, planTracks, runTracks } from "../util/prepList";
import DishEditor from "../components/DishEditor";
import FinishBy, { clock } from "../components/FinishBy";
import { clockOf, finishDate, normalizeTime, planStart } from "../util/kitchen";
import { cancelCookReminder, reminderTime, scheduleCookReminder } from "../util/reminders";
import { itemsFromParams, itemsSignature, resolveItems } from "../util/cookItems";
import { usePrefs } from "../util/prefs";
import { count } from "../util/hebrew";
import { useFocusEffect } from "@react-navigation/native";
import { cancelAllTimerAlerts, cancelTimerAlert, scheduleTimerAlert, setCookingScreenActive, warnIfSilent } from "../util/timerAlerts";
import { loadCookRun, saveCookRun } from "../util/planStore";
import { formatQty, normalizeRecipe, timeLabel } from "../util/recipeUtils";
import {
  allDone,
  blockedBy,
  buildTracks,
  completeStep,
  currentTrack,
  minutesLeft,
  mmss,
  simulate,
  skipTimer,
  startRun,
  tickRun,
  timerLeft,
  toggleTimer,
  upcoming,
  workBlocks,
} from "../util/cookSession";
import { Glass, GlassButton, PressableScale } from "../components/UI/glass";
import { stepCountdown } from "./countdownAnchor";
import Button from "../components/UI/Button";
import { ALIGN_START, F, G, R, SHADOWS, withAlpha } from "../constants/theme";

const MUTED = G.onDarkMuted;
const SOFT = G.darkLine;
const WHITE = G.onDark;
const AMBER = G.cookWarn;


// Clock time `minutes` after `base` (a Date).
const clockAt = (base, minutes) => clock(new Date(base.getTime() + minutes * 60000));

/** Hands-on and self-cooking minutes, dishes in the oven and the most burners at once. */
function kitchenFacts(plan) {
  let hands = 0;
  let passive = 0;
  for (const lane of plan.lanes) {
    for (const seg of lane) {
      if (seg.kind === "passive") passive += seg.end - seg.start;
      else hands += seg.end - seg.start;
    }
  }
  const ovenDishes = new Set(plan.order.filter((o) => o.resource === "oven").map((o) => o.ti)).size;
  // Peak number of burners in use together.
  const edges = [];
  for (const o of plan.order) {
    if (o.resource === "stove") edges.push([o.at, 1], [o.at + o.minutes, -1]);
  }
  edges.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  let cur = 0;
  let burners = 0;
  for (const [, d] of edges) {
    cur += d;
    burners = Math.max(burners, cur);
  }
  return { hands: Math.round(hands), passive: Math.round(passive), ovenDishes, burners };
}

function Badge({ n, color, size = 20 }) {
  return (
    <View
      accessible={false}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text style={{ fontFamily: F.bold, fontSize: size * 0.6, color: G.cookBg }}>{n}</Text>
    </View>
  );
}


// ---- Liquid Glass pieces ---------------------------------------------------

// Soft ambient glow: stacked translucent circles read as a radial gradient (no SVG needed).
function Glow({ color, size, top, left, right, alpha = 0.075, steps = 7 }) {
  return (
    <View pointerEvents="none" style={{ position: "absolute", top, left, right, width: size, height: size, marginLeft: left === "50%" ? -size / 2 : 0 }}>
      {Array.from({ length: steps }, (_, k) => {
        const d = size * (1 - k / steps);
        return (
          <View
            key={k}
            style={{
              position: "absolute",
              width: d,
              height: d,
              borderRadius: d / 2,
              top: (size - d) / 2,
              left: (size - d) / 2,
              backgroundColor: withAlpha(color, alpha),
            }}
          />
        );
      })}
    </View>
  );
}

function Ambient({ color, color2 }) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={{ position: "absolute", top: 0, left: 0, right: 0, height: 640, overflow: "hidden" }}>
        <Glow color={color} size={640} top={-170} left="50%" alpha={0.021} steps={30} />
      </View>
      {color2 ? (
        <View style={{ position: "absolute", top: 330, left: 0, right: 0, height: 520, overflow: "hidden" }}>
          <Glow color={color2} size={460} top={0} left={-260} alpha={0.014} steps={24} />
        </View>
      ) : null}
    </View>
  );
}

// A ring that fills with progress (0..1), drawn with two clipped half-rings (no react-native-svg).
function Ring({ size = 44, width = 4.5, progress = 0, color, track = G.darkFill3, children }) {
  const p = Math.max(0, Math.min(1, progress));
  const half = size / 2;
  const arc = (rot) => ({
    position: "absolute",
    width: size,
    height: size,
    borderRadius: half,
    borderWidth: width,
    borderColor: "transparent",
    borderTopColor: color,
    borderRightColor: color,
    transform: [{ rotate: `${rot}deg` }],
  });
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <View style={{ position: "absolute", width: size, height: size, borderRadius: half, borderWidth: width, borderColor: track }} />
      {p > 0 && (
        <>
          <View style={{ position: "absolute", top: 0, left: half, width: half, height: size, overflow: "hidden" }}>
            <View style={[arc(-135 + Math.min(p, 0.5) * 360), { left: -half, top: 0 }]} />
          </View>
          <View style={{ position: "absolute", top: 0, left: 0, width: half, height: size, overflow: "hidden" }}>
            <View style={[arc(45 + Math.max(0, p - 0.5) * 360), { left: 0, top: 0 }]} />
          </View>
        </>
      )}
      {children}
    </View>
  );
}

// Dark glass capsule button with text ("מוכן כבר").
function MiniCapsule({ label, onPress }) {
  return (
    <Button size="sm" variant="onDarkSoft" title={label} onPress={onPress} style={styles.miniCapsule} />
  );
}

// One "במקביל" row: ring (tap to pause), name, line of status, time or tag.
function ParallelRow({ track, sub, time, progress, paused, tag, onRing, onSkip }) {
  return (
    <Glass variant="dark" radius={26} style={styles.parRow}>
      {onRing ? (
        <PressableScale onPress={onRing} accessibilityLabel="השהיית הטיימר">
          <Ring size={44} progress={progress || 0} color={track.color} track={withAlpha(track.color, 0.25)}>
            <Ionicons name={paused ? "play" : "pause"} size={14} color={WHITE} />
          </Ring>
        </PressableScale>
      ) : (
        <Ring size={44} progress={0} color={track.color} />
      )}
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={styles.parName} numberOfLines={2}>
          {track.title}
        </Text>
        <Text style={styles.parSub} numberOfLines={1}>
          {sub}
        </Text>
      </View>
      {time ? <Text style={styles.parTime}>{time}</Text> : null}
      {tag ? (
        <View style={styles.tag}>
          <Text style={styles.tagText}>{tag}</Text>
        </View>
      ) : null}
      {onSkip ? <MiniCapsule label="מוכן כבר" onPress={onSkip} /> : null}
    </Glass>
  );
}

// "הכל מוכן ב־18:24" + the big countdown. The end time is kept steady between ticks and only moves when the plan changes.
const HMS = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
};
// `ticking` is false while every timer is paused: the countdown then holds (see countdownAnchor).
function Countdown({ left, now, ticking }) {
  const state = useRef(null);
  state.current = stepCountdown(state.current, { left, now, ticking });
  const { at, ms, almost } = state.current;
  return (
    <View style={styles.countWrap} accessibilityLabel={almost ? "כמעט מוכן" : `נותרו כ־${Math.max(1, Math.round(left))} דקות`}>
      <Text style={styles.countSub}>{almost ? "עוד רגע" : `הכל מוכן ב־${clock(new Date(at))}`}</Text>
      <Text style={styles.countNum}>{almost ? "כמעט מוכן" : HMS(ms)}</Text>
    </View>
  );
}

// ---- Before starting: when to start, the dishes, one lane per recipe, the order of work ----
function KitchenPlan({
  tracks, plan, items, recipes, onItems, finish, onFinish, fromCookDay, now, onEditCookDay, onStart, onPick, prep, onPrep,
}) {
  const total = Math.max(1, plan.total);
  // Prep first: its minutes come before the cooking, so the start moves earlier.
  const prepMin = prep ? prep.minutes : 0;
  const blocks = workBlocks(tracks, plan.order);
  const empty = tracks.length === 0;
  const by = finish.mode === "by";
  const toast = useToast();
  const prefs = usePrefs();
  const r = planStart({ totalMin: plan.total + prepMin, finishAt: finishDate(finish.day || now, finish.time, now), now });
  // A planned start counts from the plan; starting now (or being late) counts from now.
  const base = by && !r.late ? r.startAt : now;
  const endAt = by && !r.late ? finishDate(finish.day || now, finish.time, now) : r.readyIfNow;
  const facts = kitchenFacts(plan);
  const remind = async () => {
    if (Platform.OS === "web") return toast("תזכורות זמינות באפליקציה בטלפון");
    const id = await scheduleCookReminder({
      startAt: r.startAt,
      finishBy: finish.time,
      count: tracks.length,
      prefs,
      kind: "quick", // separate from the saved cooking day's reminder
    });
    toast(id ? `נזכיר לך ב־${clockOf(new Date(r.startAt.getTime() - prefs.reminder.lead * 60000))} להתחיל לבשל` : "לא הצלחנו לקבוע תזכורת. בדקו שההתראות מאושרות");
  };
  // A reminder only makes sense while its moment (start minus the lead) is still ahead.
  const canRemind = !!reminderTime({ startAt: r.startAt, lead: prefs.reminder.lead, now });
  const waitOf = (b) => plan.waits.find((w) => w.ti === b.ti && w.si >= b.from && w.si <= b.to);
  // The n-th self-cooking segment of a lane belongs to the n-th passive step in the order.
  const passiveRes = tracks.map((_, ti) => plan.order.filter((o) => o.ti === ti && o.kind === "passive").map((o) => o.resource));
  return (
    <>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 16, paddingBottom: 16 }} showsVerticalScrollIndicator={false}>
        <View style={{ gap: 4 }}>
          <Text style={styles.planTitle}>מוכן ב־{clock(endAt)}</Text>
          <Text style={styles.planSub}>
            מתחילים {clock(base)} · {count(tracks.length, "מתכון אחד", "מתכונים")}
          </Text>
          <Text style={styles.sub}>
            {[
              prepMin ? `כולל ${prepMin} דק׳ הכנה מקדימה` : null,
              `${timeLabel(facts.hands)} עבודה`,
              `${timeLabel(facts.passive)} מתבשל לבד`,
              facts.ovenDishes ? `תנור: ${count(facts.ovenDishes, "מנה אחת", "מנות")}` : null,
              facts.burners ? (facts.burners === 1 ? "להבה אחת" : `עד ${facts.burners} להבות יחד`) : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </Text>
        </View>

        <FinishBy dark value={finish} days={!fromCookDay} totalMin={plan.total + prepMin} onChange={onFinish} now={now} />
        {/* Quick cook has no saved day, so offer a one-off reminder for this start time. */}
        {by && !fromCookDay && !r.late && !empty && prefs.reminder.on && canRemind && (
          <PressableScale onPress={remind} style={{ alignSelf: "flex-start" }}>
            <Glass variant="dark" radius={20} style={styles.remindBtn}>
              <Ionicons name="notifications-outline" size={16} color={WHITE} />
              <Text style={styles.remindText}>תזכירו לי ב־{clockOf(new Date(r.startAt.getTime() - prefs.reminder.lead * 60000))}</Text>
            </Glass>
          </PressableScale>
        )}

        {prep && <PrepPlanRow list={prep} onPress={onPrep} />}

        <Text style={styles.h2}>המנות</Text>
        <DishEditor items={items} recipes={recipes} onChange={onItems} />
        {fromCookDay && (
          <Text style={styles.sub}>
            השינויים כאן לבישול הזה בלבד. לשינוי החלוקה לשבוע:{" "}
            <Text style={styles.link} accessibilityRole="link" onPress={onEditCookDay}>
              עריכת יום הבישול
            </Text>
          </Text>
        )}

        {!empty && (
          <>
            <Glass variant="dark" radius={R.card} style={styles.chart}>
              {tracks.map((t, ti) => {
                let pi = -1;
                return (
                  <View key={t.id} style={{ gap: 6 }}>
                    <View style={styles.laneHead}>
                      <Badge n={t.n} color={t.color} size={18} />
                      <Text style={styles.laneName} numberOfLines={1}>
                        {t.title}
                      </Text>
                      <Text style={styles.laneAmount}>
                        {Math.abs(t.factor - 1) < 0.01 ? "" : `פי ${formatQty(t.factor)} · `}
                        {t.servings} מנות
                      </Text>
                    </View>
                    <View style={styles.laneTrack}>
                      {plan.lanes[ti].map((seg, i) => {
                        if (seg.kind === "passive") pi += 1;
                        const res = seg.kind === "passive" ? passiveRes[ti][pi] : null;
                        return (
                          <View
                            key={i}
                            style={{
                              position: "absolute",
                              top: 0,
                              bottom: 0,
                              start: `${(seg.start / total) * 100}%`,
                              width: `${Math.max(1.5, ((seg.end - seg.start) / total) * 100)}%`,
                              borderRadius: 5,
                              backgroundColor: t.color,
                              opacity: seg.kind === "active" ? 1 : 0.35,
                              justifyContent: "center",
                              alignItems: "flex-start",
                              paddingStart: 2,
                              overflow: "hidden",
                            }}
                          >
                            {res && (
                              <MaterialCommunityIcons
                                name={res === "oven" ? "toaster-oven" : "stove"}
                                size={10}
                                color={G.cookBg}
                              />
                            )}
                          </View>
                        );
                      })}
                    </View>
                  </View>
                );
              })}
              <View style={styles.legend}>
                <View style={styles.legendItem}>
                  <View style={[styles.legendDot, { opacity: 1 }]} />
                  <Text style={styles.legendText}>עובדים על זה</Text>
                </View>
                <View style={styles.legendItem}>
                  <View style={[styles.legendDot, { opacity: 0.35 }]} />
                  <Text style={styles.legendText}>מתבשל לבד</Text>
                </View>
              </View>
            </Glass>

            <Text style={styles.h2}>סדר העבודה</Text>
            <Glass variant="dark" radius={R.card} style={{ padding: 16, gap: 14 }}>
              {blocks.map((b, i) => {
                const t = tracks[b.ti];
                const range = b.from === b.to ? `שלב ${b.from + 1}` : `שלבים ${b.from + 1}–${b.to + 1}`;
                const then = b.wait
                  ? `ואז ${timeLabel(b.wait)} מתבשל לבד, עוברים למתכון הבא`
                  : b.last
                  ? "וסיימנו את המתכון"
                  : "";
                const w = waitOf(b);
                return (
                  <View key={i} style={styles.orderRow}>
                    <Text style={styles.orderTime}>{clockAt(base, prepMin + b.at)}</Text>
                    <Badge n={t.n} color={t.color} size={18} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={styles.orderText} numberOfLines={1}>
                        <Text style={{ color: t.color }}>{t.short}</Text> · {range}
                      </Text>
                      <Text style={styles.orderSub} numberOfLines={2}>
                        {t.steps[b.from].text}
                      </Text>
                      {!!w && <Text style={styles.orderWait}>{w.resource === "oven" ? "מחכים לתנור" : "מחכים ללהבה"}</Text>}
                      {!!then && <Text style={styles.orderThen}>{then}</Text>}
                    </View>
                  </View>
                );
              })}
            </Glass>
          </>
        )}
      </ScrollView>
      <Button
        variant="onDark"
        style={styles.capsule}
        title={empty ? "בחירת מתכונים" : "מתחילים לבשל"}
        icon={empty ? "add" : "flame"}
        onPress={empty ? onPick : onStart}
      />
    </>
  );
}

const statusOf = (s, now, isCurrent) => {
  const left = timerLeft(s, now);
  if (s.phase === "done") return { text: "סיימנו", dir: "rtl" };
  if (left !== null) return { text: mmss(left), dir: "ltr" };
  return { text: isCurrent ? "עכשיו" : "בתור", dir: "rtl" };
};

// What holds the oven ("oven") or a burner: the soonest end of its running timers
// (ms from now), or null when every holder is paused.
function holdEnd(tracks, run, resource, now) {
  const ends = run
    .filter((s, ti) => s.phase === "waiting" && tracks[ti].steps[s.i].resource === resource)
    .map((s) => timerLeft(s, now));
  return ends.length ? Math.min(...ends) : null;
}

// How far a running timer has come (0..1).
const timerProgress = (track, s, now) => {
  const total = (track.steps[s.i].minutes || 0) * 60000;
  const left = timerLeft(s, now);
  return total > 0 && left !== null ? 1 - left / total : 0;
};

// ---- Option A: one step at a time -------------------------------------------
function Guided({ tracks, run, now, current, kitchen, onPick, onDone, onSkip, onPause, onPrev, canPrev, prepSaved }) {
  const upNext = current >= 0 ? upcoming(tracks, run, current, now) : [];
  const waiting = run
    .map((s, ti) => ({ s, ti }))
    .filter((x) => x.s.phase === "waiting" || x.s.phase === "paused")
    .sort((a, b) => timerLeft(a.s, now) - timerLeft(b.s, now));
  // Recipes ready for a step but held back by a full oven or burners.
  const held = run
    .map((s, ti) => ({ s, ti, resource: s.phase === "ready" && ti !== current ? blockedBy(tracks, run, ti, kitchen) : null }))
    .filter((x) => x.resource);
  const t = current >= 0 ? tracks[current] : null;
  // Nothing to do because the oven or burners are full: say until when.
  let busy = null;
  if (!t) {
    const stuck = run.map((_, ti) => ({ ti, resource: blockedBy(tracks, run, ti, kitchen) })).find((x) => x.resource);
    if (stuck) {
      const ends = run
        .map((s, ti) => ({ s, ti }))
        .filter(({ s, ti }) => (s.phase === "waiting" || s.phase === "paused") && tracks[ti].steps[s.i].resource === stuck.resource)
        .map(({ s }) => timerLeft(s, now));
      busy = { ...stuck, ms: ends.length ? Math.min(...ends) : 0 };
    }
  }
  const step = t ? t.steps[run[current].i] : null;

  const parallel =
    waiting.length + held.length > 0 ? (
      <View style={{ gap: 10 }}>
        <Text style={styles.h3}>במקביל</Text>
        {waiting.map(({ s, ti }) => (
          <ParallelRow
            key={`w${ti}`}
            track={tracks[ti]}
            sub={s.phase === "paused" ? "בהשהיה" : "מתבשל לבד"}
            time={mmss(timerLeft(s, now))}
            progress={timerProgress(tracks[ti], s, now)}
            paused={s.phase === "paused"}
            onRing={() => onPause(ti)}
            onSkip={() => onSkip(ti)}
          />
        ))}
        {held.map(({ ti, resource }) => {
          const ms = holdEnd(tracks, run, resource, now);
          return (
            <ParallelRow
              key={`h${ti}`}
              track={tracks[ti]}
              sub={`${resource === "oven" ? "מחכים לתנור" : "מחכים ללהבה"} ${ms === null ? "בהשהיה" : `עד ${clock(new Date(now + ms))}`}`}
              tag={resource === "oven" ? "תנור" : "להבה"}
            />
          );
        })}
      </View>
    ) : null;

  return (
    <>
      <View style={styles.chips}>
        {tracks.map((tr, ti) => {
          const s = run[ti];
          const on = ti === current;
          const st = statusOf(s, now, on);
          return (
            <PressableScale
              key={tr.id}
              accessibilityLabel={`${tr.title}, ${on ? "השלב הנוכחי" : st.text}`}
              disabled={s.phase !== "ready"}
              onPress={() => onPick(ti)}
              style={[
                styles.chip,
                { backgroundColor: on ? G.darkFill2 : G.darkFillFaint, borderColor: on ? tr.color : G.darkFill },
              ]}
            >
              <View style={styles.chipTop}>
                <Badge n={tr.n} color={tr.color} size={16} />
                <Text style={styles.chipName} numberOfLines={1}>
                  {tr.short}
                </Text>
              </View>
              <Text style={[styles.chipStatus, { color: on ? tr.color : WHITE, writingDirection: st.dir }]}>{st.text}</Text>
            </PressableScale>
          );
        })}
      </View>

      {t ? (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 18, paddingBottom: 12 }} showsVerticalScrollIndicator={false}>
          <Glass variant="dark" radius={32} style={styles.stepCard}>
            <View style={styles.rowCenter}>
              <View style={[styles.dot, { backgroundColor: t.color, ...glowShadow(t.color) }]} />
              <Text style={[styles.curName, { color: t.color }]} numberOfLines={1}>
                {t.title} · שלב {run[current].i + 1} מתוך {t.steps.length}
                {step.part ? ` · ${step.part}` : ""}
              </Text>
            </View>
            <StepText
              large
              dark
              style={styles.bigStep}
              text={step.text}
              ingredients={t.ingredients}
              stage={t.stages[run[current].i]}
            />
            <PrepTag names={step.prepTag} />
            {step.kind === "passive" && (
              <View style={styles.passiveNote}>
                <Ionicons name="timer-outline" size={18} color={MUTED} />
                <Text style={styles.passiveText}>
                  אחרי השלב הזה זה מתבשל לבד {step.minutes} דקות, ואפשר לעבור לשאר המתכונים.
                </Text>
              </View>
            )}
          </Glass>
          {parallel}
          {upNext.length > 0 && (
            <View style={{ gap: 8 }}>
              <Text style={styles.h3}>אחר כך</Text>
              {upNext.map((u, i) => (
                <View key={i} style={styles.upRow}>
                  <Badge n={tracks[u.ti].n} color={tracks[u.ti].color} />
                  <View style={{ flex: 1, gap: 1 }}>
                    <Text style={styles.upWhen}>
                      {u.when === "next" ? (
                        "מיד אחרי השלב הזה"
                      ) : (
                        <Text>
                          כשהטיימר של {tracks[u.ti].short} מסתיים, בעוד{" "}
                          <Text style={{ writingDirection: "ltr" }}>{mmss(u.ms)}</Text>
                        </Text>
                      )}
                    </Text>
                    <Text style={styles.upText} numberOfLines={2}>
                      {tracks[u.ti].steps[u.si].text}
                    </Text>
                    <PrepTag names={tracks[u.ti].steps[u.si].prepTag} style={{ marginTop: 2 }} />
                  </View>
                </View>
              ))}
            </View>
          )}
          {prepSaved?.removed > 0 && (
            <Text style={[styles.sub, { textAlign: "center" }]}>
              {prepSaved.removed === 1 ? "שלב חיתוך אחד כבר בוצע בהכנה" : `${prepSaved.removed} שלבי חיתוך כבר בוצעו בהכנה`}
              {prepSaved.minutes > 0 ? ` · חסכתם כ־${prepSaved.minutes} דק׳` : ""}
            </Text>
          )}
        </ScrollView>
      ) : (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 16, paddingTop: 10 }} showsVerticalScrollIndicator={false}>
          {busy ? (
            <>
              <Text style={styles.waitTitle}>
                {busy.resource === "oven" ? "התנור תפוס" : "כל הלהבות תפוסות"} עד {clock(new Date(now + busy.ms))}
              </Text>
              <Text style={styles.sub}>
                {tracks[busy.ti].short} מחכה {busy.resource === "oven" ? "לתנור" : "ללהבה"}. עד אז אפשר לנקות או להכין את השולחן.
              </Text>
            </>
          ) : (
            <>
              <Text style={styles.waitTitle}>הכל מתבשל, אפשר לנשום</Text>
              <Text style={styles.sub}>המתכון הבא מחכה לטיימר שלו. עד אז אפשר לנקות או להכין את השולחן.</Text>
            </>
          )}
          {parallel}
        </ScrollView>
      )}

      <View style={styles.footer}>
        <PressableScale disabled={!canPrev} accessibilityLabel="השלב הקודם" onPress={onPrev} style={!canPrev && { opacity: 0.35 }}>
          <Glass variant="dark" radius={30} style={styles.prev}>
            <Ionicons name="arrow-forward" size={24} color={WHITE} />
          </Glass>
        </PressableScale>
        {t && (
          <Button
            variant="onDark"
            style={[styles.capsule, { flex: 1 }]}
            title={step.kind === "passive" ? `סיימתי, מפעילים טיימר` : "סיימתי, הלאה"}
            onPress={() => onDone(current)}
          />
        )}
      </View>
    </>
  );
}

const glowShadow = (color) =>
  Platform.OS === "web"
    ? { boxShadow: `0 0 10px ${color}` }
    : { shadowColor: color, shadowOpacity: 0.9, shadowRadius: 6, shadowOffset: { width: 0, height: 0 } };

// ---- Option B: every recipe on one board -----------------------------------
function Board({ tracks, run, now, current, kitchen, onDone, onSkip, onPause }) {
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 12, paddingBottom: 16 }} showsVerticalScrollIndicator={false}>
      {tracks.map((t, ti) => {
        const s = run[ti];
        if (s.phase === "done") {
          return (
            <Glass key={t.id} variant="dark" radius={R.card} style={[styles.card, { opacity: 0.55 }]}>
              <View style={styles.rowCenter}>
                <Badge n={t.n} color={t.color} />
                <Text style={styles.cardName}>{t.title}</Text>
                <Ionicons name="checkmark" size={18} color={t.color} />
              </View>
            </Glass>
          );
        }
        const step = t.steps[s.i];
        const left = timerLeft(s, now);
        const ready = s.phase === "ready";
        // The oven or burners are full of running timers: no start yet.
        const blocked = ready ? blockedBy(tracks, run, ti, kitchen) : null;
        const holdMs = blocked ? holdEnd(tracks, run, blocked, now) : null;
        return (
          <Glass
            key={t.id}
            variant="dark"
            radius={R.card}
            style={[styles.card, ready && ti === current && { borderWidth: 1.5, borderColor: t.color }]}
          >
            <View style={styles.rowCenter}>
              <Badge n={t.n} color={t.color} />
              <Text style={styles.cardName} numberOfLines={1}>
                {t.title}
              </Text>
              <Text style={styles.sub}>
                שלב {s.i + 1} מתוך {t.steps.length}
              </Text>
            </View>
            <View style={styles.bar}>
              <View
                style={{
                  height: 4,
                  borderRadius: 2,
                  width: `${(s.i / t.steps.length) * 100}%`,
                  backgroundColor: t.color,
                }}
              />
            </View>
            <StepText
              dark
              style={styles.cardStep}
              text={step.text}
              ingredients={t.ingredients}
              stage={t.stages[s.i]}
            />
            <PrepTag names={step.prepTag} style={{ marginTop: 0 }} />
            {left !== null ? (
              <View style={styles.rowCenter}>
                <PressableScale onPress={() => onPause(ti)} accessibilityLabel="השהיית הטיימר">
                  <Ring size={44} progress={timerProgress(t, s, now)} color={t.color} track={withAlpha(t.color, 0.25)}>
                    <Ionicons name={s.phase === "paused" ? "play" : "pause"} size={14} color={WHITE} />
                  </Ring>
                </PressableScale>
                <View style={{ flex: 1, gap: 0 }}>
                  <Text style={styles.parSub}>מתבשל לבד</Text>
                  <Text style={styles.cardTimer}>{mmss(left)}</Text>
                </View>
                <MiniCapsule label="מוכן כבר" onPress={() => onSkip(ti)} />
              </View>
            ) : blocked ? (
              <Text style={[styles.waitsYou, { color: t.color }]}>
                {blocked === "oven" ? "מחכים לתנור" : "מחכים ללהבה"}{" "}
                {holdMs === null ? "בהשהיה" : `עד ${clock(new Date(now + holdMs))}`}
              </Text>
            ) : (
              <View style={styles.rowCenter}>
                <Text style={[styles.waitsYou, { color: t.color }]}>
                  {s.fromTimer ? "מחכה לך, הטיימר הסתיים" : "מחכה לך"}
                </Text>
                <Button
                  variant="onDark"
                  size="sm"
                  icon="checkmark"
                  style={styles.doneBtn}
                  title={step.kind === "passive" ? "סיימתי, מפעילים טיימר" : "סיימתי את השלב"}
                  onPress={() => onDone(ti)}
                />
              </View>
            )}
          </Glass>
        );
      })}
    </ScrollView>
  );
}

/**
 * Cooking several recipes at once. route.params: { dishes } or { picks, people }, finishBy, date, fromCookDay; resume: true continues the saved run.
 * Shows the kitchen plan first, then the guided queue or the recipe board.
 */
function CookTogetherScreen({ navigation, route }) {
  useKeepAwake();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const prefs = usePrefs();
  const params = route.params || {};
  const [recipes, setRecipes] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [items, setItems] = useState(() => itemsFromParams(params));
  // When to cook: now, or finish by a time (a cooking day passes its date and time).
  const [finish, setFinish] = useState(() => {
    const time = normalizeTime(params.finishBy);
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(params.date || "");
    const day = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date();
    return time ? { mode: "by", day, time } : { mode: "now", day, time: "18:00" };
  });
  const [clockNow, setClockNow] = useState(() => new Date());
  // Identifies the dishes this screen was opened with, even after they are edited here.
  const origin = useMemo(() => itemsSignature(itemsFromParams(params)), []); // eslint-disable-line react-hooks/exhaustive-deps
  const signature = useMemo(() => itemsSignature(items), [items]);
  const baseTracks = useMemo(() => (recipes ? buildTracks(resolveItems(items, recipes)) : null), [items, recipes]);
  const [phase, setPhase] = useState("plan"); // plan | prep | run
  // The prep list of these dishes, its ticked rows, and whether the run starts after the prep was done.
  const prepList = useMemo(() => (baseTracks ? buildPrepList(baseTracks) : null), [baseTracks]);
  const [prepChecked, setPrepChecked] = useState([]);
  const [prepApplied, setPrepApplied] = useState(false);
  const prepRef = useRef({ done: false, checked: [] });
  prepRef.current = { done: prepApplied, checked: prepChecked };
  const prepRun = useMemo(() => (prepApplied && baseTracks && prepList ? applyPrep(baseTracks, prepList) : null), [prepApplied, baseTracks, prepList]);
  const tracks = prepRun ? prepRun.tracks : baseTracks;
  const [run, setRun] = useState(null);
  const [history, setHistory] = useState([]);
  const [preferred, setPreferred] = useState(null);
  const [view, setView] = useState(null); // null = the default from settings
  const [now, setNow] = useState(Date.now());
  const startedAt = useRef(Date.now()); // when this cooking began, also after it is resumed
  const leaving = useRef(false);
  const runRef = useRef(null);
  runRef.current = run;
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  // One "completed" per cooking run, however many times the screen re-renders after the last step.
  const completedSent = useRef(false);
  useEffect(() => {
    if (run && allDone(run) && !completedSent.current) {
      completedSent.current = true;
      track(EVENTS.cook_session_completed, { recipe_count: tracks?.length || 0 });
    }
  }, [run, tracks]);

  useEffect(() => {
    let alive = true;
    (async () => {
      let all;
      let saved;
      try {
        const rows = (await fetchAllRecipesWithCategories()) || [];
        all = rows.map(normalizeRecipe);
        saved = await loadCookRun();
      } catch {
        // otherwise recipes stays null and the screen is an empty dark view with no way out
        if (alive) setLoadError(true);
        return;
      }
      if (!alive) return;
      setRecipes(all);
      // A session left more than 12 hours ago is stale, not something to resume.
      // It resumes when it began from these same params (even if its dishes were
      // edited since); older saves without an origin must match the dishes exactly.
      const fresh = saved && Date.now() - (saved.at || 0) < 12 * 3600 * 1000;
      const savedItems = (saved?.origin || params.resume) && Array.isArray(saved?.items) ? saved.items : items;
      // `resume` (from Home) takes the fresh saved run whatever it began from.
      const same = params.resume && Array.isArray(saved?.items) ? true : saved?.origin ? saved.origin === origin : saved?.signature === signature;
      let built = buildTracks(resolveItems(savedItems, all));
      const prepSaved = saved?.prep || null;
      if (fresh && same && !saved.run && prepSaved?.phase === "prep" && prefsRef.current.prepFirst) {
        // The app closed in the middle of the prep: back to the same list with the same ticks.
        setItems(savedItems);
        setPrepChecked(Array.isArray(prepSaved.checked) ? prepSaved.checked : []);
        setPhase("prep");
        return;
      }
      // A run that began after the prep has the prep's steps taken out: rebuild the same tracks.
      built = runTracks(built, !!prepSaved?.done);
      if (fresh && same && saved.run?.length === built.length) {
        setItems(savedItems);
        setPrepApplied(!!prepSaved?.done);
        setPrepChecked(Array.isArray(prepSaved?.checked) ? prepSaved.checked : []);
        startedAt.current = saved.startedAt || saved.at;
        setRun(saved.run);
        setPhase("run");
      } else if (saved && !fresh) {
        // Only a stale run is discarded. A fresh run of other dishes keeps its alerts:
        // the user left it on purpose and may come back to it.
        cancelAllTimerAlerts("cook:");
      }
    })();
    return () => {
      alive = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the planned start current while the plan is open.
  useEffect(() => {
    if (phase !== "plan") return undefined;
    const id = setInterval(() => setClockNow(new Date()), 30000);
    return () => clearInterval(id);
  }, [phase]);

  // The plan shown before cooking is simulated on the tracks the run will use (prep-only steps gone when prep comes first).
  const planned = useMemo(
    () => (!baseTracks ? null : prepApplied ? { tracks, prepMin: 0, on: false } : planTracks(baseTracks, prefs.prepFirst, prepList)),
    [baseTracks, tracks, prepApplied, prefs.prepFirst, prepList]
  );
  const plan = useMemo(() => (planned ? simulate(planned.tracks, undefined, null, prefs.kitchen) : null), [planned, prefs.kitchen]);

  // Remember the place in the session.
  const persist = useCallback(
    (next) => {
      saveCookRun(
        next && !allDone(next)
          ? { origin, items, signature, run: next, at: Date.now(), startedAt: startedAt.current, prep: prepRef.current }
          : null
      ).catch(() => {});
    },
    [origin, items, signature]
  );

  // The prep list in progress: the ticks survive the app closing before cooking starts.
  const persistPrep = useCallback(
    (checked) => {
      saveCookRun({ origin, items, signature, run: null, at: Date.now(), startedAt: startedAt.current, prep: { phase: "prep", done: false, checked } }).catch(() => {});
    },
    [origin, items, signature]
  );

  const update = useCallback(
    (next, { record = true } = {}) => {
      if (record) setHistory((h) => [...h.slice(-30), runRef.current]);
      setRun(next);
      persist(next);
    },
    [persist]
  );

  // One tick a second moves the clocks and starts the next step when a timer ends.
  useEffect(() => {
    if (phase !== "run") return undefined;
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      const cur = runRef.current;
      if (!cur) return;
      const { run: next, finished } = tickRun(tracks, cur, t);
      if (finished.length) {
        update(next, { record: false });
        try {
          Vibration.vibrate([0, 500, 250, 500, 250, 500]);
        } catch (e) {
          // no vibration on this device
        }
        toast(`⏰ ${tracks[finished[0]].short}: הטיימר הסתיים`);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [phase, tracks, update, toast]);

  // Running timers ring as notifications even with the app in the background; a lane whose timer stopped loses its alert.
  useEffect(() => {
    if (phase !== "run" || !run || !tracks) return;
    run.forEach((s, ti) => {
      if (s.phase === "waiting" && tracks[ti]) {
        scheduleTimerAlert({ key: `cook:${ti}`, endAt: s.endsAt, title: `⏰ ${tracks[ti].short}`, body: "הטיימר הסתיים" });
      } else {
        cancelTimerAlert(`cook:${ti}`);
      }
    });
  }, [run, phase, tracks]);

  // Leaving a live cook (✕ or Android back) asks first: keep the saved run, or stop and clear it.
  // While this screen is focused, a ringing timer shows its own toast instead of a banner.
  useFocusEffect(
    useCallback(() => {
      setCookingScreenActive(true);
      return () => setCookingScreenActive(false);
    }, [])
  );
  const allowLeave = useRef(false);
  const cooking = phase === "run" && !!run && !allDone(run);
  const cookingRef = useRef(false);
  cookingRef.current = cooking;
  const confirmLeave = useCallback(
    (action) => {
      const go = () => {
        allowLeave.current = true;
        if (action) navigation.dispatch(action);
        else navigation.goBack();
      };
      const stop = () => {
        persist(null);
        cancelAllTimerAlerts("cook:");
        go();
      };
      if (Platform.OS === "web") {
        // no Alert.alert on web; OK leaves and keeps the run (no destructive stop via confirm),
        // Cancel stays (the guard is re-armed by the next leave attempt)
        if (window.confirm("לצאת מהבישול? אפשר להמשיך מאותה נקודה אחר כך")) go();
        return;
      }
      Alert.alert("לעצור את הבישול?", "אפשר להמשיך מאותה נקודה אחר כך", [
        { text: "להמשיך לבשל", style: "cancel" },
        { text: "לצאת ולהמשיך אחר כך", onPress: go },
        {
          text: "לסיים ולעצור",
          style: "destructive",
          onPress: stop,
        },
      ]);
    },
    [navigation, persist]
  );
  useEffect(
    () =>
      navigation.addListener?.("beforeRemove", (e) => {
        if (allowLeave.current || !cookingRef.current) return;
        e.preventDefault();
        confirmLeave(e.data.action);
      }),
    [navigation, confirmLeave]
  );

  if (loadError) {
    return (
      <View style={[styles.root, { paddingTop: insets.top + 12 }]}>
        <View style={styles.header}>
          <GlassButton variant="dark" icon="close" accessibilityLabel="יציאה מהבישול" onPress={() => navigation.goBack()} />
        </View>
        <Text style={{ fontFamily: F.medium, fontSize: 16, color: G.white, textAlign: "center", marginTop: 40 }}>
          לא הצלחנו לטעון את המתכונים
        </Text>
      </View>
    );
  }
  if (!tracks || !plan || !recipes) return <View style={styles.root} />;

  const view_ = view || prefs.cookView;
  const prepOn = prefs.prepFirst && prepList.count > 0;
  const openPrep = () => {
    track(EVENTS.cook_prep_started, { item_count: prepList.count });
    persistPrep(prepChecked);
    setPhase("prep");
  };
  const togglePrep = (key) => {
    const next = prepChecked.includes(key) ? prepChecked.filter((k) => k !== key) : [...prepChecked, key];
    setPrepChecked(next);
    persistPrep(next);
  };
  // done: the run starts with the prep's steps already taken out.
  const start = (done = false) => {
    const started = runTracks(baseTracks, done, prepList);
    prepRef.current = { ...prepRef.current, done };
    setPrepApplied(done);
    cancelCookReminder(params.fromCookDay ? "day" : "quick"); // cooking has begun
    cancelAllTimerAlerts("cook:"); // nothing from an earlier run
    startedAt.current = Date.now();
    completedSent.current = false;
    track(EVENTS.cook_session_started, { recipe_count: baseTracks.length, mode: finish.mode, from_plan: !!params.fromCookDay });
    update(startRun(started), { record: false });
    setNow(Date.now());
    setPhase("run");
  };
  const finishPrep = (skipped) => {
    track(EVENTS.cook_prep_finished, { item_count: prepList.count, skipped });
    start(!skipped);
  };
  const current = run ? currentTrack(tracks, run, preferred, prefs.kitchen) : -1;
  const finished = run ? allDone(run) : false;
  const left = run ? minutesLeft(tracks, run, now, prefs.kitchen) : plan.total;
  const elapsedMin = Math.max(0, Math.round((now - startedAt.current) / 60000));

  const onDone = (ti) => {
    setPreferred(null);
    const next = completeStep(tracks, run, ti, Date.now());
    update(next);
    if (next[ti]?.phase === "waiting") warnIfSilent(toast);
  };
  const onSkip = (ti) => update(skipTimer(tracks, run, ti, Date.now()));
  const onPause = (ti) => update(toggleTimer(run, ti, Date.now()), { record: false });
  const onPrev = () => {
    const prev = history[history.length - 1];
    if (!prev) return;
    setHistory((h) => h.slice(0, -1));
    setRun(prev);
    persist(prev);
  };
  const close = () => {
    if (phase === "prep") {
      // back to the plan: the ticks stay while the screen is open, the saved prep is cleared
      saveCookRun(null).catch(() => {});
      setPhase("plan");
    } else if (cooking) confirmLeave();
    else navigation.goBack();
  };
  const finishCooking = () => {
    if (leaving.current) return; // a second tap would also close the screen under this one
    leaving.current = true;
    persist(null);
    navigation.goBack();
  };
  const changeView = (v) => {
    setView(v);
  };


  return (
    <View
      style={[
        styles.root,
        { paddingTop: insets.top + 12, paddingBottom: Math.max(insets.bottom, 16) + 8 },
      ]}
    >
      <StatusBar style="light" />
      <Ambient color={G.cookGlowA} color2={G.cookGlowB} />
      <View style={styles.header}>
        <GlassButton variant="dark" icon="close" accessibilityLabel="יציאה מהבישול" onPress={close} />
        {phase === "run" && !finished ? (
          <Glass variant="dark" radius={22} style={styles.switch}>
            <View accessibilityRole="radiogroup" style={{ flexDirection: "row", gap: 2 }}>
              {[
                ["guided", "מודרך"],
                ["board", "לוח"],
              ].map(([k, label]) => (
                <PressableScale
                  key={k}
                  accessibilityState={{ selected: view_ === k }}
                  onPress={() => changeView(k)}
                  style={[styles.switchBtn, view_ === k && styles.switchOn]}
                >
                  <Text style={[styles.switchText, view_ !== k && { opacity: 0.7 }]}>{label}</Text>
                </PressableScale>
              ))}
            </View>
          </Glass>
        ) : (
          <Text style={styles.time}>{phase === "plan" ? `סך הכל ${timeLabel(Math.round(plan.total + (prepOn ? prepList.minutes : 0)))}` : ""}</Text>
        )}
        <View style={{ width: 44 }} />
      </View>

      {phase === "run" && !finished && <Countdown left={left} now={now} ticking={run.some((s) => s.phase !== "paused" && s.phase !== "done")} />}

      {phase === "plan" && (
        <KitchenPlan
          tracks={planned.tracks}
          plan={plan}
          items={items}
          recipes={recipes}
          onItems={setItems}
          finish={finish}
          onFinish={setFinish}
          fromCookDay={!!params.fromCookDay}
          now={clockNow}
          onEditCookDay={() =>
            // "Meal Plan" is a tab inside the "Home" stack route: pop back to it (a plain navigate never leaves this screen)
            navigation.popTo("Home", { screen: "Meal Plan", params: { openCookDay: Date.now() } })
          }
          onStart={prepOn ? openPrep : () => start(false)}
          prep={prepOn ? prepList : null}
          onPrep={openPrep}
          // an empty plan is not a dead end: back to the picker (it replaces this screen, so back does not return to the empty plan)
          onPick={() => (navigation.replace ? navigation.replace("QuickCook") : navigation.navigate("QuickCook"))}
        />
      )}

      {phase === "prep" && (
        <PrepList list={prepList} checked={prepChecked} onToggle={togglePrep} onReady={() => finishPrep(false)} onSkip={() => finishPrep(true)} />
      )}

      {phase === "run" && finished && (
        <View style={styles.finished}>
          <Glass variant="dark" radius={52} style={styles.finishBadge}>
            <Ionicons name="checkmark" size={56} color={G.cookStep} />
          </Glass>
          <Text style={styles.finishTitle}>הכל מוכן, בתיאבון</Text>
          <Text style={styles.finishSub}>
            בישלתם {count(tracks.length, "מתכון אחד", "מתכונים")} תוך {count(elapsedMin, "דקה אחת", "דקות")}.
          </Text>
          <Button variant="onDark" title="סיום" onPress={finishCooking} style={[styles.capsule, { alignSelf: "stretch", marginTop: 18 }]} />
        </View>
      )}

      {phase === "run" && !finished && view_ === "guided" && (
        <Guided
          tracks={tracks}
          run={run}
          now={now}
          current={current}
          kitchen={prefs.kitchen}
          onPick={setPreferred}
          onDone={onDone}
          onSkip={onSkip}
          onPause={onPause}
          onPrev={onPrev}
          canPrev={history.length > 0}
          prepSaved={prepRun}
        />
      )}
      {phase === "run" && !finished && view_ === "board" && (
        <Board
          tracks={tracks}
          run={run}
          now={now}
          current={current}
          kitchen={prefs.kitchen}
          onDone={onDone}
          onSkip={onSkip}
          onPause={onPause}
        />
      )}
    </View>
  );
}

export default CookTogetherScreen;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: G.cookBg, paddingHorizontal: 16, gap: 12, overflow: "hidden" },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, minHeight: 44 },
  time: { flex: 1, textAlign: "center", fontFamily: F.semi, fontSize: 15, color: MUTED },
  switch: { padding: 3, height: 44 },
  switchBtn: { height: 38, paddingHorizontal: 18, borderRadius: 19, justifyContent: "center" },
  switchOn: { backgroundColor: G.darkFillSwitch },
  switchText: { fontFamily: F.semi, fontSize: 14, color: WHITE },
  countWrap: { alignItems: "center", marginTop: 4 },
  countSub: { fontFamily: F.semi, fontSize: 14, color: G.onDark3 },
  countNum: {
    fontFamily: F.light,
    fontSize: 72,
    lineHeight: 80,
    letterSpacing: -2.5,
    color: WHITE,
    fontVariant: ["tabular-nums"],
    writingDirection: "ltr",
    textAlign: "center",
  },
  capsule: { height: 60, borderRadius: 30, ...SHADOWS.dark },
  miniCapsule: { height: 34, borderRadius: 17 },
  remindBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 9, paddingHorizontal: 16 },
  remindText: { fontFamily: F.medium, fontSize: 13, color: WHITE },
  sub: { fontFamily: F.body, fontSize: 13, lineHeight: 19, color: MUTED },
  planSub: { fontFamily: F.medium, fontSize: 15, lineHeight: 20, color: G.onDark2 },
  planTitle: { fontFamily: F.display900, fontSize: 34, lineHeight: 40, letterSpacing: -0.7, color: WHITE },
  chart: { padding: 16, gap: 12 },
  laneHead: { flexDirection: "row", alignItems: "center", gap: 8 },
  laneName: { flex: 1, fontFamily: F.semi, fontSize: 14, color: WHITE },
  laneAmount: { fontFamily: F.body, fontSize: 12, color: MUTED },
  laneTrack: { height: 12, borderRadius: 6, backgroundColor: G.darkFillSoft },
  legend: { flexDirection: "row", gap: 18, marginTop: 2 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendDot: { width: 14, height: 8, borderRadius: 4, backgroundColor: WHITE },
  legendText: { fontFamily: F.medium, fontSize: 12, color: MUTED },
  h2: { fontFamily: F.display700, fontSize: 20, color: WHITE },
  h3: { fontFamily: F.semi, fontSize: 13, color: G.onDarkFaint, marginHorizontal: 6 },
  orderRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  orderTime: { width: 44, fontFamily: F.bold, fontSize: 14, color: WHITE, writingDirection: "ltr", textAlign: "left", fontVariant: ["tabular-nums"] },
  orderText: { fontFamily: F.semi, fontSize: 14, lineHeight: 20, color: WHITE },
  orderSub: { fontFamily: F.body, fontSize: 13, lineHeight: 19, color: MUTED },
  orderWait: { fontFamily: F.medium, fontSize: 12, color: AMBER },
  link: { fontFamily: F.semi, color: WHITE, textDecorationLine: "underline" },
  orderThen: { fontFamily: F.body, fontSize: 12, lineHeight: 17, color: MUTED, fontStyle: "italic" },
  chips: { flexDirection: "row", gap: 6 },
  chip: {
    flex: 1,
    minWidth: 0,
    minHeight: 58,
    borderRadius: 18,
    borderWidth: 1.5,
    padding: 8,
    justifyContent: "center",
    gap: 4,
  },
  chipTop: { flexDirection: "row", alignItems: "center", gap: 5 },
  chipName: { flex: 1, fontFamily: F.semi, fontSize: 13, color: WHITE },
  chipStatus: { fontFamily: F.bold, fontSize: 14, textAlign: ALIGN_START, fontVariant: ["tabular-nums"] },
  rowCenter: { flexDirection: "row", alignItems: "center", gap: 8 },
  stepCard: { padding: 20, gap: 12 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  curName: { flex: 1, fontFamily: F.bold, fontSize: 13 },
  bigStep: { fontFamily: F.bold, fontSize: 28, lineHeight: 36, letterSpacing: -0.5, color: WHITE },
  passiveNote: { flexDirection: "row", gap: 8, alignItems: "flex-start" },
  passiveText: { flex: 1, fontFamily: F.body, fontSize: 13, lineHeight: 19, color: MUTED },
  parRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
  parName: { fontFamily: F.semi, fontSize: 16, color: WHITE },
  parSub: { fontFamily: F.body, fontSize: 13, color: G.onDarkMuted },
  parTime: { fontFamily: F.medium, fontSize: 22, color: WHITE, writingDirection: "ltr", fontVariant: ["tabular-nums"] },
  tag: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, backgroundColor: G.tagBg },
  tagText: { fontFamily: F.semi, fontSize: 13, color: AMBER },
  upRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: G.darkFillFaint,
    borderWidth: 1,
    borderColor: G.darkFillSoft,
    borderRadius: 22,
    padding: 12,
    minHeight: 58,
  },
  upWhen: { fontFamily: F.body, fontSize: 12, color: MUTED },
  upText: { fontFamily: F.medium, fontSize: 15, color: WHITE },
  waitTitle: { fontFamily: F.display700, fontSize: 28, lineHeight: 34, letterSpacing: -0.4, color: WHITE },
  footer: { flexDirection: "row", gap: 10, alignItems: "center" },
  prev: { width: 60, height: 60, alignItems: "center", justifyContent: "center" },
  card: { padding: 16, gap: 10 },
  cardName: { flex: 1, fontFamily: F.semi, fontSize: 16, color: WHITE },
  bar: { height: 4, borderRadius: 2, backgroundColor: G.darkLine, flexDirection: "row" },
  cardStep: { fontFamily: F.medium, fontSize: 16, lineHeight: 27, color: WHITE, minHeight: 44 },
  cardTimer: { fontFamily: F.medium, fontSize: 28, color: WHITE, writingDirection: "ltr", textAlign: ALIGN_START, fontVariant: ["tabular-nums"] },
  waitsYou: { flex: 1, fontFamily: F.semi, fontSize: 14 },
  doneBtn: { height: 44, borderRadius: 22 },
  finished: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  finishBadge: { width: 104, height: 104, alignItems: "center", justifyContent: "center", marginBottom: 8 },
  finishTitle: { fontFamily: F.display900, fontSize: 34, letterSpacing: -0.7, color: WHITE },
  finishSub: { fontFamily: F.body, fontSize: 16, color: MUTED },
});
