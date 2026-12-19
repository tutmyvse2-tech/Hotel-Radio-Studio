"use client";

import { ArrowUp, Folder, FolderPlus, HardDrive, Home } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api } from "./api";
import { Modal, Spinner, useToast } from "./ui";

interface FsResp {
  path: string;
  parent: string | null;
  dirs: { name: string; path: string }[];
  writable: boolean;
  home: string;
  drives: string[];
}

export function FolderPicker({
  initial, onSelect, onClose,
}: {
  initial: string;
  onSelect: (dir: string) => void;
  onClose: () => void;
}) {
  const toast = useToast();
  const [data, setData] = useState<FsResp | null>(null);
  const [loading, setLoading] = useState(true);
  const [pathInput, setPathInput] = useState(initial);
  const [newName, setNewName] = useState("");

  const load = useCallback(
    async (p: string) => {
      setLoading(true);
      try {
        const res = await api<FsResp>(`/api/fs?path=${encodeURIComponent(p)}`);
        setData(res);
        setPathInput(res.path);
      } catch (e) {
        toast(e instanceof Error ? e.message : "Ошибка чтения папки", "err");
      } finally {
        setLoading(false);
      }
    },
    [toast],
  );

  // Первичное чтение папки. Запрос делаем прямо в эффекте: setLoading внутри load()
  // выполнился бы синхронно и вызвал каскадный рендер.
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const res = await api<FsResp>(`/api/fs?path=${encodeURIComponent(initial)}`);
        if (!alive) return;
        setData(res);
        setPathInput(res.path);
      } catch (e) {
        if (alive) toast(e instanceof Error ? e.message : "Ошибка чтения папки", "err");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [initial, toast]);

  const mkdir = async () => {
    if (!data || !newName.trim()) return;
    try {
      const res = await api<{ path: string }>("/api/fs", { method: "POST", json: { path: data.path, name: newName.trim() } });
      setNewName("");
      await load(res.path);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Не удалось создать папку", "err");
    }
  };

  return (
    <Modal
      title="Выбор папки для партий"
      onClose={onClose}
      width="max-w-2xl"
      footer={
        <>
          <span className="mr-auto truncate text-xs text-slate-400">
            Каждая партия создаст внутри свой каталог <span className="mono">B001_…</span>
          </span>
          <button className="btn" onClick={onClose}>Отмена</button>
          <button className="btn btn-primary" disabled={!data?.writable} onClick={() => data && onSelect(data.path)}>
            Выбрать эту папку
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void load(pathInput);
          }}
        >
          <input className="input mono" value={pathInput} onChange={(e) => setPathInput(e.target.value)} aria-label="Путь" />
          <button className="btn" type="submit">Перейти</button>
        </form>
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn btn-sm" disabled={!data?.parent} onClick={() => data?.parent && load(data.parent)}>
            <ArrowUp size={14} /> Вверх
          </button>
          <button className="btn btn-sm" onClick={() => data && load(data.home)}>
            <Home size={14} /> Домашняя
          </button>
          {data?.drives.map((d) => (
            <button key={d} className="btn btn-sm" onClick={() => load(d)}>
              <HardDrive size={14} /> {d}
            </button>
          ))}
          {data && !data.writable ? <span className="chip border-red-400/40 text-red-300">нет прав на запись</span> : null}
        </div>

        <div className="card-flat max-h-[40vh] min-h-[200px] overflow-y-auto p-1.5">
          {loading ? (
            <div className="grid h-40 place-items-center text-slate-400"><Spinner /></div>
          ) : data?.dirs.length ? (
            data.dirs.map((d) => (
              <button
                key={d.path}
                className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition hover:bg-white/8"
                onClick={() => load(d.path)}
              >
                <Folder size={16} className="text-amber-300/80" />
                {d.name}
              </button>
            ))
          ) : (
            <div className="grid h-40 place-items-center text-sm text-slate-500">Вложенных папок нет</div>
          )}
        </div>

        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void mkdir();
          }}
        >
          <input className="input" placeholder="Новая папка (например, HotelRadio)" value={newName} onChange={(e) => setNewName(e.target.value)} />
          <button className="btn" type="submit" disabled={!newName.trim()}>
            <FolderPlus size={15} /> Создать
          </button>
        </form>
      </div>
    </Modal>
  );
}
