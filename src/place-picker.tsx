import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { findPlaces, type Municipality } from "./locations";

export function placeLabel(row: Municipality) {
  return `${row[1]} ${row[2]}`;
}

type SearchProps = {
  rows: Municipality[];
  label?: string;
  active?: boolean;
  onSelect: (id: string) => void;
};

export function PlaceSearch({
  rows,
  label,
  active = true,
  onSelect,
}: SearchProps) {
  const [query, setQuery] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const settings = label !== undefined;
  const { rows: matches, total } = findPlaces(rows, query);
  useLayoutEffect(() => {
    if (active) input.current?.focus();
  }, [active]);
  return (
    <>
      <input
        type="search"
        ref={input}
        id={settings ? "settings-query" : "query"}
        aria-label={label ?? "地点を検索"}
        placeholder={label ?? "市区町村・都道府県で絞り込む"}
        value={query}
        onChange={(e) => setQuery(e.currentTarget.value)}
      />
      <p
        className="sub"
        id={settings ? "settings-search-status" : "search-status"}
        role="status"
      >
        {!query.trim()
          ? "市区町村名を入力してください。"
          : !total
            ? "候補がありません。都道府県名や別の表記もお試しください。"
            : total > matches.length
              ? `${total}件のうち${matches.length}件を表示。名前を追加して絞り込めます。`
              : `${total}件`}
      </p>
      <div id={settings ? "settings-list" : "list"}>
        {matches.map((row) => (
          <button type="button" key={row[0]} onClick={() => onSelect(row[0])}>
            {placeLabel(row)}
          </button>
        ))}
      </div>
    </>
  );
}

const slots = ["自宅", "職場"];

export function Settings({
  rows,
  places,
  prefs,
  onSave,
}: {
  rows: Municipality[];
  places: Map<string, Municipality>;
  prefs: string[];
  onSave: (ids: string[]) => boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const open = useRef<HTMLButtonElement>(null);
  const edits = useRef<(HTMLButtonElement | null)[]>([]);
  const [draft, setDraft] = useState(prefs);
  const [edit, setEdit] = useState<{ slot: number; key: number }>();
  const [feedback, setFeedback] = useState<"success" | "error">();
  const timer = useRef<number>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  function save() {
    const saved = onSave(draft);
    dialog.current?.close();
    clearTimeout(timer.current);
    setFeedback(saved ? "success" : "error");
    if (saved)
      timer.current = window.setTimeout(() => setFeedback(undefined), 3000);
  }

  return (
    <>
      <header>
        <strong>🌤️ 天気予報</strong>
        <button
          id="settings-open"
          type="button"
          ref={open}
          onClick={() => {
            setDraft(prefs);
            setEdit(undefined);
            dialog.current?.showModal();
            edits.current[0]?.focus();
          }}
        >
          地点設定
        </button>
      </header>
      <div id="settings-feedback" data-state={feedback}>
        <p id="settings-status" role="status" aria-atomic="true">
          {feedback === "success"
            ? "地点設定を保存しました。"
            : feedback === "error"
              ? "このブラウザーでは保存できないため、変更は今回だけ反映されます。"
              : ""}
        </p>
        {feedback === "error" && (
          <button
            id="settings-dismissible"
            type="button"
            onClick={() => {
              setFeedback(undefined);
              open.current?.focus();
            }}
          >
            閉じる
          </button>
        )}
      </div>
      <dialog
        ref={dialog}
        id="location-settings"
        aria-labelledby="settings-title"
        onClose={() => open.current?.focus()}
      >
        <form
          id="settings-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (document.activeElement?.id !== "settings-query") save();
          }}
        >
          <h2 id="settings-title">地点設定</h2>
          <p className="sub">
            予報画面の「自宅」「職場」で開く地点を選びます。
          </p>
          {slots.map((label, i) => {
            const id = i === 0 ? "usual" : "office";
            const row = places.get(draft[i]);
            return (
              <div className="row setting-row" key={label}>
                <div>
                  <small>{label}</small>
                  <p id={`${id}-name`}>{row && placeLabel(row)}</p>
                </div>
                <button
                  ref={(button) => {
                    edits.current[i] = button;
                  }}
                  type="button"
                  id={`${id}-edit`}
                  aria-label={`${label}の地点を変更`}
                  onClick={() =>
                    setEdit({ slot: i, key: (edit?.key ?? 0) + 1 })
                  }
                >
                  変更
                </button>
              </div>
            );
          })}
          {edit && (
            <div id="settings-search">
              <PlaceSearch
                key={edit.key}
                rows={rows}
                label={`${slots[edit.slot]}の地点を検索`}
                onSelect={(id) => {
                  setDraft(draft.map((old, i) => (i === edit.slot ? id : old)));
                  setEdit(undefined);
                  edits.current[edit.slot]?.focus();
                }}
              />
            </div>
          )}
          <div className="row settings-actions">
            <button
              id="settings-cancel"
              type="button"
              onClick={() => dialog.current?.close()}
            >
              キャンセル
            </button>
            <button type="submit">保存</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
