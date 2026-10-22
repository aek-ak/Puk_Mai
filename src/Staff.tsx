import React, { useEffect, useRef, useState } from "react";
import {
  ClipboardList,
  Users,
  Leaf,
  Plus,
  AlertCircle,
  Search,
  Check,
  Send,
  Package,
  FileDown,
  Filter,
  Settings,
  ChevronRight,
  ShieldCheck,
} from "lucide-react";
import {
  api,
  activityLabel,
  dayLabel,
  Entity,
  statuses,
  Workspace,
} from "./client";
import WorkDetail, { TraceView } from "./WorkDetail";
import { InputRequestForm } from "./Farmer";

export default function Staff({
  workspace,
  view,
  navigate,
  refresh,
}: {
  workspace: Workspace;
  view: string;
  navigate: (v: string) => void;
  refresh: () => void;
}) {
  const [tasks, setTasks] = useState<Entity[]>([]),
    [counts, setCounts] = useState<Record<string, number>>({}),
    [items, setItems] = useState<Entity[]>([]),
    [activities, setActivities] = useState<Entity[]>([]),
    [bags, setBags] = useState<Entity[]>([]),
    [lots, setLots] = useState<Entity[]>([]),
    [receipts, setReceipts] = useState<Entity[]>([]),
    [selected, setSelected] = useState<{ kind: string; item: Entity } | null>(
      null,
    ),
    [message, setMessage] = useState(""),
    [reason, setReason] = useState(""),
    [batchAck, setBatchAck] = useState(false),
    [createRequest, setCreateRequest] = useState(false),
    [busy, setBusy] = useState(false),
    [trace, setTrace] = useState<any>(null);
  const [filters, setFilters] = useState({
      member: "",
      plot: "",
      cycle: "",
      status: "",
      assignee: "",
    }),
    [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [nc, setNc] = useState({
    plot_id: workspace.plots[0]?.id || "",
    cycle_id: workspace.plots[0]?.cycle_id || "",
    activity_id: null as string | null,
    description: "",
    assignee_id:
      workspace.people.find(
        (p) => p.member_id === workspace.plots[0]?.member_id,
      )?.id || "",
    due_date: workspace.today,
    hold_produce: true,
  });
  const [harvest, setHarvest] = useState(""),
    [warehouse, setWarehouse] = useState(
      workspace.demo_mode ? "คลังชุมชนสาธิต" : "",
    ),
    [bagRows, setBagRows] = useState([{ code: "", weight_kg: "" }]),
    [lotName, setLotName] = useState(""),
    [weights, setWeights] = useState<Record<string, string>>({}),
    [report, setReport] = useState("activities"),
    [settings, setSettings] = useState(workspace.settings);
  const role = workspace.user.role;
  const loadSequence = useRef(0);
  const eligibleActivity = (item: Entity) =>
    item.assigned_to === workspace.user.id &&
    (
      {
        extension: "submitted",
        inspector: "extension_reviewed",
        manager: "inspected",
      } as Record<string, string>
    )[role] === item.status;
  const load = async () => {
    const sequence = ++loadSequence.current;
    try {
      const [queue, acts] = await Promise.all([
        api("/tasks"),
        api<Entity[]>("/activities"),
      ]);
      const itemPath: Record<string, string> = {
        requests: "/work/input_request",
        inspections: "/work/nonconformity",
        registry: "/registry?activity=all&include_unapproved=true",
        amendments: "/work/amendment",
      };
      const nextItems = itemPath[view]
        ? await api<Entity[]>(itemPath[view])
        : [];
      const inventory =
        view === "receiving"
          ? await Promise.all([
              api<Entity[]>("/work/receipt"),
              api<Entity[]>("/work/lot"),
              api<Entity[]>("/inventory"),
            ])
          : null;
      if (sequence !== loadSequence.current) return;
      setTasks(queue.tasks);
      setCounts(queue.counts);
      setActivities(acts);
      setItems(nextItems);
      setSelectedIds((ids) =>
        ids.filter((id) =>
          queue.tasks.some(
            (t: Entity) =>
              t.kind === "activity" && t.id === id && eligibleActivity(t),
          ),
        ),
      );
      if (inventory) {
        setReceipts(inventory[0]);
        setLots(inventory[1]);
        setBags(inventory[2]);
      }
    } catch (e) {
      if (sequence === loadSequence.current) setMessage((e as Error).message);
    }
  };
  useEffect(() => {
    setSelected(null);
    setTrace(null);
    setItems([]);
    setSelectedIds([]);
    setMessage("");
  }, [view]);
  useEffect(() => {
    void load();
    return () => {
      loadSequence.current++;
    };
  }, [view, workspace]);
  useEffect(() => {
    setSelectedIds([]);
    setBatchAck(false);
  }, [
    filters.member,
    filters.plot,
    filters.cycle,
    filters.status,
    filters.assignee,
  ]);
  useEffect(() => {
    setBatchAck(false);
  }, [selectedIds]);
  const changed = (result: Entity) => {
    setSelected((s) => (s ? { ...s, item: result } : null));
    void load();
    refresh();
  };
  const filtered = (list: Entity[]) =>
    list.filter(
      (a) =>
        (!filters.member || a.member_id === filters.member) &&
        (!filters.plot || (a.plot?.id || a.plot_id) === filters.plot) &&
        (!filters.cycle || (a.cycle?.id || a.cycle_id) === filters.cycle) &&
        (!filters.status || a.status === filters.status) &&
        (!filters.assignee ||
          (a.assigned_to || a.assignee_id) === filters.assignee),
    );
  const filterBar = (
    <div className="filter-bar">
      <span>
        <Filter size={19} />
        กรองงาน
      </span>
      <select
        aria-label="กรองสมาชิก"
        value={filters.member}
        onChange={(e) =>
          setFilters((f) => ({
            ...f,
            member: e.target.value,
            plot: "",
            cycle: "",
          }))
        }
      >
        <option value="">สมาชิกทั้งหมด</option>
        {workspace.members.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name}
          </option>
        ))}
      </select>
      <select
        aria-label="กรองแปลง"
        value={filters.plot}
        onChange={(e) =>
          setFilters((f) => ({ ...f, plot: e.target.value, cycle: "" }))
        }
      >
        <option value="">แปลงทั้งหมด</option>
        {workspace.plots
          .filter((p) => !filters.member || p.member_id === filters.member)
          .map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
      </select>
      <select
        aria-label="กรองรอบ"
        value={filters.cycle}
        onChange={(e) => setFilters((f) => ({ ...f, cycle: e.target.value }))}
      >
        <option value="">ทุกรอบการผลิต</option>
        {workspace.cycles
          .filter(
            (c) =>
              (!filters.plot || c.plot_id === filters.plot) &&
              (!filters.member || c.member_id === filters.member),
          )
          .map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} · {c.plot_id}
            </option>
          ))}
      </select>
      <select
        aria-label="กรองสถานะ"
        value={filters.status}
        onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
      >
        <option value="">ทุกสถานะ</option>
        {Object.entries(statuses).map(([k, n]) => (
          <option key={k} value={k}>
            {n}
          </option>
        ))}
      </select>
      <select
        aria-label="กรองผู้รับผิดชอบ"
        value={filters.assignee}
        onChange={(e) =>
          setFilters((f) => ({ ...f, assignee: e.target.value }))
        }
      >
        <option value="">ผู้รับผิดชอบทั้งหมด</option>
        {workspace.people.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
    </div>
  );
  const card = (item: Entity, kind: string) => (
    <div className="staff-work-row" key={item.id}>
      {kind === "activity" && view === "tasks" && eligibleActivity(item) && (
        <label className="checkbox compact-check">
          <input
            type="checkbox"
            aria-label={"เลือกกิจกรรม " + item.id}
            checked={selectedIds.includes(item.id)}
            onChange={(e) =>
              setSelectedIds((ids) =>
                e.target.checked
                  ? [...ids, item.id]
                  : ids.filter((i) => i !== item.id),
              )
            }
          />
        </label>
      )}
      <button
        className="staff-work-card"
        onClick={() => setSelected({ item, kind })}
      >
        <span className="small-icon">
          {kind === "activity" ? <Leaf /> : <ClipboardList />}
        </span>
        <div>
          <small>
            {workspace.members.find((m) => m.id === item.member_id)?.name ||
              "ทะเบียนส่วนกลาง"}{" "}
            · {item.plot?.name || item.plot_id || item.code || ""}
          </small>
          <h3>
            {item.name ||
              item.fields?.item ||
              item.description ||
              "คำขอแก้ไขข้อมูล"}
          </h3>
          <p>
            {item.context
              ? `${activityLabel(item.context.activity, item.input_kind || item.registry_snapshot?.category)} · ${item.fields.quantity} ${item.fields.unit} · ${dayLabel(item.context.activity_date)}`
              : item.purpose || item.reason || ""}
          </p>
          <span className="status-pill">{statuses[item.status]}</span>
          {item.overdue && <span className="error-pill">เกินกำหนด</span>}
        </div>
        <ChevronRight size={20} />
      </button>
    </div>
  );
  const submitBatch = async () => {
    const list = tasks.filter(
      (t) => selectedIds.includes(t.id) && t.kind === "activity",
    );
    if (!list.length) return;
    const action =
      role === "extension"
        ? "complete"
        : role === "inspector"
          ? "inspect"
          : role === "manager"
            ? "approve"
            : "submit";
    try {
      await api("/activity-batches", {
        entries: list.map((t) => ({ id: t.id, version: t.version })),
        action,
        reason,
        acknowledge_rules: batchAck,
      });
      setSelectedIds([]);
      setMessage("ทำรายการเป็นชุดเรียบร้อย");
      await load();
    } catch (e) {
      setMessage((e as Error).message);
    }
  };
  const receive = async () => {
    setBusy(true);
    try {
      const result = await api("/receiving", {
        harvest_id: harvest,
        warehouse,
        bags: bagRows.map((b) => ({
          code: b.code,
          weight_kg: Number(b.weight_kg),
        })),
        client_request_id: crypto.randomUUID(),
      });
      setMessage(
        `รับผลผลิตแล้ว ${result.actual_weight_kg} กิโลกรัม · ${statuses[result.status]}`,
      );
      setBagRows([{ code: "", weight_kg: "" }]);
      setHarvest("");
      await load();
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const createLot = async () => {
    setBusy(true);
    try {
      const result = await api("/lots", {
        name: lotName,
        allocations: Object.entries(weights)
          .filter(([, v]) => Number(v) > 0)
          .map(([bag_id, v]) => ({ bag_id, weight_kg: Number(v) })),
        client_request_id: crypto.randomUUID(),
      });
      setMessage("สร้างล็อต " + result.code + " แล้ว");
      setWeights({});
      setLotName("");
      await load();
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const title =
    (
      {
        tasks: "งานของฉัน",
        members: "สมาชิกและแปลง",
        requests: "คำขอปัจจัย",
        inspections: "การตรวจและข้อบกพร่อง",
        receiving: "รับผลผลิตและล็อต",
        reports: "รายงาน",
        registry: "ทะเบียนกลาง",
        amendments: "คำขอแก้ไขข้อมูล",
        settings: "เกณฑ์ตรวจ",
      } as any
    )[view] || "งานของฉัน";
  if (createRequest)
    return (
      <InputRequestForm
        workspace={workspace}
        onDone={() => {
          setCreateRequest(false);
          void load();
        }}
      />
    );
  return (
    <>
      <div className="intro">
        <div>
          <span className="eyebrow">พื้นที่ทำงานเจ้าหน้าที่</span>
          <h1>{title}</h1>
          <p>
            {role === "auditor"
              ? "อ่านและส่งออกรายงานเฉพาะพื้นที่ที่ได้รับอนุญาต"
              : "ทุกงานมีผู้รับผิดชอบและประวัติการดำเนินการ"}
          </p>
        </div>
        {role === "extension" && (
          <button className="primary" onClick={() => navigate("record")}>
            <Plus size={18} />
            บันทึกแทนสมาชิก
          </button>
        )}
      </div>
      {message && (
        <div className="notice" role="status">
          <AlertCircle size={18} />
          {message}
        </div>
      )}
      {selected ? (
        <WorkDetail
          key={selected.kind + selected.item.id}
          workspace={workspace}
          item={selected.item}
          kind={selected.kind}
          onBack={() => {
            setSelected(null);
            void load();
          }}
          onChange={changed}
        />
      ) : (
        <>
          {view === "tasks" && (
            <>
              <div className="stat-grid">
                {Object.entries({
                  incomplete: "ข้อมูลไม่ครบ",
                  waiting: "รอตรวจ",
                  returned: "ส่งกลับแก้ไข",
                  overdue: "เกินกำหนด",
                  held: "รายการถูกพัก",
                }).map(([key, label]) => (
                  <div className="stat-card" key={key}>
                    <span>{label}</span>
                    <strong>{counts[key] || 0}</strong>
                  </div>
                ))}
              </div>
              {filterBar}
              {selectedIds.length > 0 && (
                <section className="batch-bar">
                  <strong>
                    เลือก {selectedIds.length} กิจกรรม (สมาชิก/แปลง/รอบเดียวกัน)
                  </strong>
                  <input
                    aria-label="เหตุผลพิจารณาเป็นชุด"
                    placeholder="เหตุผลพิจารณาชุดนี้"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  />
                  <button
                    className="primary"
                    onClick={() => void submitBatch()}
                  >
                    <Send size={18} />
                    ส่งต่อ / พิจารณาเป็นชุด
                  </button>
                  {role === "manager" && (
                    <label className="checkbox">
                      <input
                        type="checkbox"
                        checked={batchAck}
                        onChange={(e) => setBatchAck(e.target.checked)}
                      />
                      ตรวจข้อแจ้งเตือนของทุกรายการในชุดแล้ว
                    </label>
                  )}
                </section>
              )}
              <div className="history-list">
                {filtered(tasks).map((t) => card(t, t.kind))}
                {!filtered(tasks).length && (
                  <section className="panel empty-state">
                    <Check size={38} />
                    <h2>ไม่มีงานในคิวนี้</h2>
                    <p>เมื่อสมาชิกส่งงาน ระบบจะมอบหมายตามพื้นที่</p>
                  </section>
                )}
              </div>
            </>
          )}
          {view === "members" && (
            <>
              {filterBar}
              <div className="member-grid">
                {workspace.members
                  .filter((m) => !filters.member || m.id === filters.member)
                  .map((m) => (
                    <section className="panel member-card" key={m.id}>
                      <h2>
                        <Users size={20} />
                        {m.name}
                      </h2>
                      <small>
                        {m.code} · {m.area_id} · ข้อมูลสมมุติ
                      </small>
                      {workspace.plots
                        .filter(
                          (p) =>
                            p.member_id === m.id &&
                            (!filters.plot || p.id === filters.plot),
                        )
                        .map((p) => (
                          <div className="member-plot" key={p.id}>
                            <Leaf size={21} />
                            <div>
                              <strong>{p.name}</strong>
                              <p>
                                {p.crop} · {p.area} ไร่
                              </p>
                              <small>
                                {
                                  workspace.cycles.find(
                                    (c) => c.id === p.cycle_id,
                                  )?.standard
                                }{" "}
                                · {p.cycle}
                              </small>
                            </div>
                            <button
                              className="text-button"
                              onClick={() => {
                                setFilters((f) => ({ ...f, plot: p.id }));
                                navigate("tasks");
                              }}
                            >
                              <Search size={17} />
                              ดูงาน
                            </button>
                          </div>
                        ))}
                    </section>
                  ))}
              </div>
            </>
          )}
          {["requests", "registry", "amendments"].includes(view) && (
            <>
              {filterBar}
              {view === "requests" && role === "extension" && (
                <button
                  className="primary spaced"
                  onClick={() => setCreateRequest(true)}
                >
                  <Plus size={18} />
                  ขอปัจจัยแทนสมาชิก
                </button>
              )}
              <div className="history-list spaced">
                {filtered(items).map((item) =>
                  card(
                    item,
                    view === "requests"
                      ? "input_request"
                      : view === "registry"
                        ? "registry"
                        : "amendment",
                  ),
                )}
                {!items.length && (
                  <section className="panel">ยังไม่มีรายการ</section>
                )}
              </div>
            </>
          )}
          {view === "inspections" && (
            <>
              {filterBar}
              {["inspector", "manager"].includes(role) && (
                <section className="panel spaced">
                  <h2>
                    <Plus size={20} />
                    เปิดข้อบกพร่อง
                  </h2>
                  <div className="form-grid spaced">
                    <label>
                      แปลง
                      <select
                        value={nc.plot_id}
                        onChange={(e) => {
                          const p = workspace.plots.find(
                            (p) => p.id === e.target.value,
                          );
                          setNc((n) => ({
                            ...n,
                            plot_id: p?.id || "",
                            activity_id: null,
                            cycle_id: p?.cycle_id || "",
                            assignee_id:
                              workspace.people.find(
                                (u) => u.member_id === p?.member_id,
                              )?.id || "",
                          }));
                        }}
                      >
                        {workspace.plots.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      กิจกรรม (ถ้ามี)
                      <select
                        value={nc.activity_id || ""}
                        onChange={(e) =>
                          setNc((n) => ({
                            ...n,
                            activity_id: e.target.value || null,
                          }))
                        }
                      >
                        <option value="">ระดับแปลง / รอบการผลิต</option>
                        {activities
                          .filter(
                            (a) =>
                              a.plot.id === nc.plot_id &&
                              a.cycle.id === nc.cycle_id &&
                              (!["inspector"].includes(role) ||
                                a.assigned_to === workspace.user.id),
                          )
                          .map((a) => (
                            <option key={a.id} value={a.id}>
                              {activityLabel(
                                a.context.activity,
                                a.input_kind || a.registry_snapshot?.category,
                              )}{" "}
                              · {a.fields.item}
                            </option>
                          ))}
                      </select>
                    </label>
                    <label className="wide">
                      รายละเอียดข้อบกพร่อง
                      <textarea
                        value={nc.description}
                        onChange={(e) =>
                          setNc((n) => ({ ...n, description: e.target.value }))
                        }
                      />
                    </label>
                    <label>
                      ผู้รับผิดชอบ
                      <select
                        value={nc.assignee_id}
                        onChange={(e) =>
                          setNc((n) => ({ ...n, assignee_id: e.target.value }))
                        }
                      >
                        {workspace.people
                          .filter(
                            (u) =>
                              (u.role === "farmer" &&
                                u.member_id ===
                                  workspace.plots.find(
                                    (p) => p.id === nc.plot_id,
                                  )?.member_id) ||
                              (u.role === "extension" &&
                                u.areas.includes(
                                  workspace.plots.find(
                                    (p) => p.id === nc.plot_id,
                                  )?.area_id,
                                )),
                          )
                          .map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.name}
                            </option>
                          ))}
                      </select>
                    </label>
                    <label>
                      วันครบกำหนด
                      <input
                        type="date"
                        value={nc.due_date}
                        onChange={(e) =>
                          setNc((n) => ({ ...n, due_date: e.target.value }))
                        }
                      />
                    </label>
                  </div>
                  <label className="checkbox">
                    <input
                      type="checkbox"
                      checked={nc.hold_produce}
                      onChange={(e) =>
                        setNc((n) => ({ ...n, hold_produce: e.target.checked }))
                      }
                    />
                    พักผลผลิตจนกว่าจะแก้ไขและปิดข้อบกพร่อง
                  </label>
                  <button
                    className="primary"
                    disabled={!nc.description.trim()}
                    onClick={async () => {
                      try {
                        await api("/nonconformities", nc);
                        setNc((n) => ({ ...n, description: "" }));
                        setMessage("เปิดข้อบกพร่องและมอบหมายแล้ว");
                        await load();
                      } catch (e) {
                        setMessage((e as Error).message);
                      }
                    }}
                  >
                    <Send size={18} />
                    เปิดและมอบหมายงาน
                  </button>
                </section>
              )}
              <div className="history-list spaced">
                {filtered(items).map((i) => card(i, "nonconformity"))}
              </div>
            </>
          )}
          {view === "receiving" && (
            <>
              {role === "warehouse" && (
                <section className="panel">
                  <h2>
                    <Package size={23} />
                    ชั่งรับผลผลิต
                  </h2>
                  <div className="form-grid spaced">
                    <label className="wide">
                      อ้างอิงกิจกรรมเก็บเกี่ยว
                      <select
                        value={harvest}
                        onChange={(e) => setHarvest(e.target.value)}
                      >
                        <option value="">เลือกกิจกรรมที่สมาชิกส่งแล้ว</option>
                        {activities
                          .filter(
                            (a) =>
                              a.context.activity === "harvest" &&
                              !["draft", "returned"].includes(a.status),
                          )
                          .map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.plot.name} · {a.fields.quantity}{" "}
                              {a.fields.unit} · {statuses[a.status]}
                            </option>
                          ))}
                      </select>
                    </label>
                    <label className="wide">
                      คลัง
                      <input
                        value={warehouse}
                        onChange={(e) => setWarehouse(e.target.value)}
                      />
                    </label>
                  </div>
                  <p className="muted">
                    กรอกน้ำหนักชั่งจริง แยกจากปริมาณที่เกษตรกรแจ้ง
                  </p>
                  {bagRows.map((row, i) => (
                    <div className="bag-row" key={i}>
                      <label>
                        รหัสกระสอบชุมชน
                        <input
                          value={row.code}
                          placeholder="เว้นว่างเพื่อสร้างรหัสอัตโนมัติ"
                          onChange={(e) =>
                            setBagRows((list) =>
                              list.map((r, n) =>
                                n === i ? { ...r, code: e.target.value } : r,
                              ),
                            )
                          }
                        />
                      </label>
                      <label>
                        ชั่งจริง (กิโลกรัม)
                        <input
                          type="number"
                          min="0.001"
                          step="0.001"
                          value={row.weight_kg}
                          onChange={(e) =>
                            setBagRows((list) =>
                              list.map((r, n) =>
                                n === i
                                  ? { ...r, weight_kg: e.target.value }
                                  : r,
                              ),
                            )
                          }
                        />
                      </label>
                    </div>
                  ))}
                  <div className="action-row">
                    <button
                      className="secondary"
                      onClick={() =>
                        setBagRows((r) => [...r, { code: "", weight_kg: "" }])
                      }
                    >
                      <Plus size={17} />
                      เพิ่มกระสอบ
                    </button>
                    <button
                      className="primary"
                      disabled={
                        busy ||
                        !harvest ||
                        !bagRows.every((b) => Number(b.weight_kg) > 0)
                      }
                      onClick={() => void receive()}
                    >
                      <Check size={18} />
                      ยืนยันชั่งรับ
                    </button>
                  </div>
                </section>
              )}
              <section className="panel spaced">
                <h2>กระสอบและยอดคงเหลือ</h2>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>กระสอบ / คลัง</th>
                        <th>สถานะ</th>
                        <th>รับจริง</th>
                        <th>จัดล็อตแล้ว</th>
                        <th>คงเหลือ (กก.)</th>
                        {role === "warehouse" && <th>จัดเข้าล็อต (กก.)</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {bags.map((b) => (
                        <tr key={b.id}>
                          <td>
                            <strong>{b.code}</strong>
                            <small>{b.warehouse}</small>
                          </td>
                          <td>
                            <span className="status-pill">
                              {b.standard} · {statuses[b.status]}
                            </span>
                            {b.hold_reasons.map((r: string) => (
                              <small key={r} className="hold-reason">
                                {r}
                              </small>
                            ))}
                          </td>
                          <td>{b.weight_kg}</td>
                          <td>{b.allocated_kg}</td>
                          <td>{b.remaining_kg}</td>
                          {role === "warehouse" && (
                            <td>
                              <input
                                aria-label={"จัดล็อต " + b.code}
                                type="number"
                                min="0"
                                max={b.remaining_kg}
                                step="0.001"
                                value={weights[b.id] || ""}
                                onChange={(e) =>
                                  setWeights((w) => ({
                                    ...w,
                                    [b.id]: e.target.value,
                                  }))
                                }
                              />
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {role === "warehouse" && (
                  <div className="lot-builder">
                    <label>
                      ชื่อล็อต
                      <input
                        value={lotName}
                        onChange={(e) => setLotName(e.target.value)}
                        placeholder="ตั้งชื่อล็อตผลผลิต"
                      />
                    </label>
                    <button
                      className="primary"
                      disabled={
                        busy ||
                        !lotName.trim() ||
                        !Object.values(weights).some((v) => Number(v) > 0)
                      }
                      onClick={() => void createLot()}
                    >
                      <Package size={18} />
                      จัดเข้าล็อต
                    </button>
                  </div>
                )}
              </section>
              <section className="panel spaced">
                <h2>รายการรับผลผลิต / ปลดพัก</h2>
                {receipts.map((r) => (
                  <button
                    key={r.id}
                    className="staff-work-card"
                    onClick={() => setSelected({ kind: "receipt", item: r })}
                  >
                    <Package size={21} />
                    <div>
                      <strong>
                        {r.actual_weight_kg} กิโลกรัม · {r.warehouse}
                      </strong>
                      <p>
                        {r.standard} · {statuses[r.status]}
                      </p>
                    </div>
                    <ChevronRight size={18} />
                  </button>
                ))}
              </section>
              <section className="panel spaced">
                <h2>ล็อตผลผลิตและการย้อนกลับ</h2>
                {lots.map((l) => (
                  <div className="lot-row" key={l.id}>
                    <div>
                      <strong>
                        {l.code} · {l.name}
                      </strong>
                      <p>
                        {l.total_kg} กิโลกรัม · {l.standard} ·{" "}
                        {statuses[l.status]}
                      </p>
                    </div>
                    <button
                      className="secondary"
                      onClick={async () => {
                        try {
                          setTrace(await api(`/lots/${l.id}/trace`));
                        } catch (e) {
                          setMessage((e as Error).message);
                        }
                      }}
                    >
                      <Search size={18} />
                      ตรวจย้อนกลับ
                    </button>
                    {role === "warehouse" && l.status === "open" && (
                      <button
                        className="primary"
                        onClick={async () => {
                          try {
                            await api(`/lots/${l.id}/close`, {
                              version: l.version,
                              action: "close",
                              reason: "ตรวจยอดและสถานะต้นทางล่าสุดก่อนปิดล็อต",
                            });
                            await load();
                            setMessage("ปิดล็อตแล้ว");
                          } catch (e) {
                            setMessage((e as Error).message);
                          }
                        }}
                      >
                        <ShieldCheck size={18} />
                        ตรวจและปิดล็อต
                      </button>
                    )}
                  </div>
                ))}
                {trace && <TraceView trace={trace} />}
              </section>
            </>
          )}
          {view === "reports" && (
            <section className="panel">
              <h2>
                <FileDown size={23} />
                ส่งออกรายงาน
              </h2>
              <p className="muted">
                คำนวณจากฐานข้อมูลจริงในขอบเขตสิทธิ์ของบัญชีที่กำลังใช้งาน
              </p>
              {filterBar}
              <label className="spaced">
                ประเภทรายงาน
                <select
                  value={report}
                  onChange={(e) => setReport(e.target.value)}
                >
                  <option value="activities">สมุดกิจกรรมรายแปลง</option>
                  <option value="queue">รายการรอตรวจ</option>
                  <option value="lots">รายงานล็อตและต้นทาง</option>
                  <option value="audit">ประวัติแก้ไข</option>
                </select>
              </label>
              <div className="action-row">
                {["pdf", "xlsx"].map((format) => (
                  <a
                    className="button primary"
                    key={format}
                    href={
                      `/api/reports/${report}.${format}?` +
                      new URLSearchParams({
                        member_id: filters.member,
                        plot_id: filters.plot,
                        cycle_id: filters.cycle,
                        status: filters.status,
                        assigned_to: filters.assignee,
                      })
                    }
                  >
                    <FileDown size={18} />
                    ดาวน์โหลด {format === "pdf" ? "PDF" : "Excel"}
                  </a>
                ))}
              </div>
            </section>
          )}
          {view === "settings" && role === "manager" && (
            <section className="panel">
              <h2>
                <Settings size={23} />
                เกณฑ์ตัวอย่าง แก้ไขได้โดยผู้จัดการ
              </h2>
              <div className="form-grid spaced">
                <label>
                  ย้อนหลังเกินกี่วันให้ส่งตรวจ
                  <input
                    type="number"
                    value={settings.backdate_days}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        backdate_days: Number(e.target.value),
                      }))
                    }
                  />
                </label>
                <label>
                  ผลผลิตต่างจากประมาณการ (%)
                  <input
                    type="number"
                    value={settings.yield_deviation_percent}
                    onChange={(e) =>
                      setSettings((s) => ({
                        ...s,
                        yield_deviation_percent: Number(e.target.value),
                      }))
                    }
                  />
                </label>
                <label className="wide">
                  เหตุผล
                  <textarea
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </label>
              </div>
              <button
                className="primary"
                onClick={async () => {
                  try {
                    setSettings(
                      await api("/settings", {
                        version: settings.version,
                        action: "edit",
                        reason,
                        fields: {
                          backdate_days: settings.backdate_days,
                          yield_deviation_percent:
                            settings.yield_deviation_percent,
                        },
                      }),
                    );
                    setMessage("บันทึกเกณฑ์ตรวจแล้ว");
                    refresh();
                  } catch (e) {
                    setMessage((e as Error).message);
                  }
                }}
              >
                <Check size={18} />
                บันทึกเกณฑ์
              </button>
            </section>
          )}
        </>
      )}
    </>
  );
}
