import { useState, useEffect, useCallback } from 'react';
import { ConnectButton, useCurrentAccount, useSignAndExecuteTransaction, useSuiClient } from '@mysten/dapp-kit';
import { Transaction } from '@mysten/sui/transactions';
import { motion, AnimatePresence } from 'framer-motion';
import { LayoutDashboard, CheckCircle, RefreshCcw, Loader2, ShieldCheck, X, Info, Trash2, Lock, User, Trophy, Wallet, PieChart, Bell, Medal, Flame, TrendingUp, Search, Activity, Users, Coins, Filter, ArrowUpRight } from 'lucide-react';

// --- SABİTLER (DİKKAT: Deploy sonrası bunları güncellemelisin) ---
const PACKAGE_ID = "0x4798fb5314609b0b13bc585109fdba0f7f750ff6702112bdf5f25b9de3b089de"; 
const ADMIN_CAP_ID = "0xa03de316238908fd93121554b79ab1c3c9f3926098ff060abb959e8fa1e9a46f";
const MODULE_NAME = "coingunu";

const ENTRY_FEE_SUI = 0.01;
const ENTRY_FEE_MIST = 10000000; 

// --- GÜVENLİ VERİ OKUMA ---
const safeStr = (val: any) => {
    try {
        if (val === null || val === undefined) return "";
        if (typeof val === 'string') return val;
        if (typeof val === 'object' && val !== null && 'fields' in val && 'bytes' in val.fields) {
            return new TextDecoder().decode(new Uint8Array(val.fields.bytes));
        }
        if (Array.isArray(val) && val.every(item => typeof item === 'number')) {
            return new TextDecoder().decode(new Uint8Array(val));
        }
        return String(val);
    } catch { return ""; }
};

// --- TOOLTIP COMPONENT ---
const Tooltip = ({ text, children }: { text: string, children: React.ReactNode }) => {
    const [isVisible, setIsVisible] = useState(false);
    return (
        <div className="relative inline-block" onMouseEnter={() => setIsVisible(true)} onMouseLeave={() => setIsVisible(false)}>
            {children}
            <AnimatePresence>
                {isVisible && (
                    <motion.div 
                        initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 5 }}
                        className="absolute bottom-full mb-2 left-1/2 -translate-x-1/2 w-48 p-2 bg-black/90 border border-white/10 rounded-lg text-[10px] text-gray-300 text-center shadow-xl z-50 pointer-events-none backdrop-blur-sm"
                    >
                        {text}
                        <div className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-2 h-2 bg-black/90 rotate-45 border-r border-b border-white/10"></div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
};

function App() {
  // STATE YÖNETİMİ
  const [activeTab, setActiveTab] = useState<'markets' | 'dashboard'>('markets');
  const [selectedPool, setSelectedPool] = useState<any>(null);
  const [isModalLoading, setIsModalLoading] = useState(false);
  
  // NOTIFICATIONS
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<{id: number, msg: string, type: 'success'|'error', time: string}[]>([]);
  
  // ADMIN & FORM STATES
  const [poolNameInput, setPoolNameInput] = useState('');
  const [poolDescInput, setPoolDescInput] = useState('');
  const [poolCapacity, setPoolCapacity] = useState<number>(5);
  const [joinId, setJoinId] = useState('');
  
  const [isCreating, setIsCreating] = useState(false);
  const [isJoining, setIsJoining] = useState(false);
  const [isActionLoading, setIsActionLoading] = useState(false);

  const [isAdmin, setIsAdmin] = useState(false);
  const [toasts, setToasts] = useState<{id: number, msg: string, type: 'success'|'error'}[]>([]);
  
  // --- DÜZELTİLDİ: Infinite Loop Önlemi (useCallback Eklendi) ---
  const addToast = useCallback((msg: string, type: 'success'|'error') => {
    const id = Date.now();
    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    
    // Add to toast list (temporary)
    setToasts(prev => [...prev, { id, msg, type }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 4000);

    // Add to persistent notification history
    setNotifications(prev => [{ id, msg, type, time }, ...prev].slice(0, 50)); // Keep last 50
  }, []);

  // --- SOUND EFFECTS (Web Audio API) ---
  const playSound = useCallback((type: 'success' | 'coin') => {
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (type === 'success') {
        // High pitch chime
        osc.type = 'sine';
        osc.frequency.setValueAtTime(523.25, ctx.currentTime); // C5
        osc.frequency.exponentialRampToValueAtTime(1046.5, ctx.currentTime + 0.1); // C6
        gain.gain.setValueAtTime(0.1, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.5);
        osc.start();
        osc.stop(ctx.currentTime + 0.5);
    } else if (type === 'coin') {
        // Coin drop sound
        osc.type = 'square';
        osc.frequency.setValueAtTime(1200, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(2000, ctx.currentTime + 0.1);
        gain.gain.setValueAtTime(0.05, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.3);
        osc.start();
        osc.stop(ctx.currentTime + 0.3);
    }
  }, []);

  const [stats, setStats] = useState({ 
    loading: true, 
    pools: [] as any[] 
  });

  const account = useCurrentAccount();
  const client = useSuiClient(); 
  const { mutate: signAndExecute } = useSignAndExecuteTransaction();

  const handlePoolNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPoolNameInput(e.target.value);
  };

  // --- ADMIN KONTROLÜ ---
  useEffect(() => {
    if (!account) { setIsAdmin(false); return; }
    const check = async () => {
        try {
            const objects = await client.getOwnedObjects({ 
                owner: account.address, 
                filter: { StructType: `${PACKAGE_ID}::${MODULE_NAME}::AdminCap` } 
            });
            // NOT: Eğer yeni deploy yaparsan buradaki ADMIN_CAP_ID değişecektir.
            setIsAdmin(objects.data.some(obj => obj.data?.objectId === ADMIN_CAP_ID));
        } catch (e) { console.error("Admin check failed:", e); setIsAdmin(false); }
    };
    check();
  }, [account, client]);

  // --- HAVUZLARI GETİR ---
  const fetchPools = useCallback(async () => {
    setStats(s => ({ ...s, loading: true }));
    try {
        const txs = await client.queryTransactionBlocks({
            filter: { MoveFunction: { package: PACKAGE_ID, module: MODULE_NAME, function: "create_room" } },
            options: { showObjectChanges: true },
            limit: 50, order: "descending"
        });

        if (!txs?.data || txs.data.length === 0) {
            setStats({ loading: false, pools: [] });
            return;
        }

        const ids = txs.data.map((tx: any) => {
            const created = tx.objectChanges?.find((c: any) => c.type === 'created' && c.objectType.includes(`${MODULE_NAME}::Room`));
            return created?.objectId;
        }).filter(Boolean) as string[];

        if (ids.length === 0) {
            setStats({ loading: false, pools: [] });
            return;
        }

        const objectsResponse = await client.multiGetObjects({ ids, options: { showContent: true } });
        const dataList = objectsResponse ? (Array.isArray(objectsResponse) ? objectsResponse : (objectsResponse.data || [])) : [];
        
        const activePools = dataList.map((obj: any) => {
            if (!obj?.data?.content?.dataType || obj.data.content.dataType !== 'moveObject') return null;
            const f = obj.data.content.fields;
            if (f.aktif_mi === false) return null; 

            // Katılımcıları parse et
            const participants = (f.katilimcilar || []).map((p: any) => ({
                address: safeStr(p.fields.addr),
                score: parseInt(p.fields.score || "0")
            }));

            return {
                id: obj.data.objectId,
                name: safeStr(f.isim),
                description: safeStr(f.aciklama),
                capacity: f.kapasite,
                status: f.doldu_mu ? "Full" : "Active",
                fee: `${ENTRY_FEE_SUI} SUI`,
                participants: participants,
                winners: (f.kazananlar || []).map(safeStr),
                digest: obj.data.digest 
            };
        }).filter(Boolean);

        setStats({ loading: false, pools: activePools });

    } catch (e) {
        console.error("Fetch Pools Error:", e);
        addToast("Failed to load pools: " + (e as Error).message, 'error');
        setStats(s => ({ ...s, loading: false }));
    }
  }, [client, addToast]); 

  useEffect(() => { fetchPools(); }, [fetchPools]);

  // --- MODAL DETAYLARI ---
  const openPoolModal = useCallback(async (poolId: string) => {
      setIsModalLoading(true);
      setSelectedPool({ id: poolId, loading: true }); 
      
      try {
          const obj = await client.getObject({ id: poolId, options: { showContent: true } });
          if (obj.data?.content?.dataType !== 'moveObject') throw new Error("Invalid object data.");
          
          const f = obj.data.content.fields as any;
          
          const participants = (f.katilimcilar || []).map((p: any) => ({
              address: safeStr(p.fields.addr),
              score: parseInt(p.fields.score || "0")
          })).sort((a: any, b: any) => b.score - a.score);

          setSelectedPool({
              id: poolId,
              name: safeStr(f.isim),
              description: safeStr(f.aciklama),
              // DÜZELTİLDİ: parseInt yerine Number kullanımı (daha güvenli bölme işlemi için)
              balance: (Number(f.kasa || "0") / 1_000_000_000).toFixed(2),
              capacity: f.kapasite,
              currentRound: f.mevcut_tur,
              participants: participants,
              paidThisRound: (f.odeme_yapanlar || []).map(safeStr),
              winners: (f.kazananlar || []).map(safeStr), 
              status: f.doldu_mu ? "Full" : "Active",
              loading: false
          });

      } catch (e: any) {
          console.error("Error opening pool modal:", e);
          addToast("Failed to load pool details: " + e.message, 'error');
          setSelectedPool(null);
      } finally {
          setIsModalLoading(false);
      }
  }, [client, addToast]);

  // --- AKSİYONLAR ---
  const createRoom = () => {
      if (!isAdmin) { addToast("Unauthorized", 'error'); return; }
      if (!poolNameInput) { addToast("Name required", 'error'); return; }
      setIsCreating(true);
      const tx = new Transaction();
      tx.moveCall({
          target: `${PACKAGE_ID}::${MODULE_NAME}::create_room`,
          arguments: [
              tx.object(ADMIN_CAP_ID),
              tx.pure.string(poolNameInput),
              tx.pure.string(poolDescInput || "Standard Pool"),
              tx.pure.u64(ENTRY_FEE_MIST),
              tx.pure.u64(poolCapacity),
              tx.pure.u8(0)
          ]
      });
      signAndExecute({ transaction: tx }, {
          onSuccess: () => {
              playSound('success');
              addToast("Pool Created!", 'success');
              setPoolNameInput('');
              setPoolDescInput('');
              setTimeout(fetchPools, 3000); 
              setIsCreating(false);
          },
          onError: (e) => { addToast(e.message, 'error'); setIsCreating(false); }
      });
  };

  const deletePool = (id: string) => {
      if (!isAdmin) { addToast("Unauthorized", 'error'); return; }
      if (!confirm("Delete?")) return;
      setIsActionLoading(true);
      const tx = new Transaction();
      tx.moveCall({ target: `${PACKAGE_ID}::${MODULE_NAME}::delete_room`, arguments: [tx.object(ADMIN_CAP_ID), tx.object(id)] });
      signAndExecute({ transaction: tx }, {
          onSuccess: () => { 
              playSound('success');
              addToast("Deleted", 'success'); 
              setSelectedPool(null); 
              setTimeout(fetchPools, 2000); 
              setIsActionLoading(false); 
          },
          onError: (e) => { addToast(e.message, 'error'); setIsActionLoading(false); }
      });
  };

  const joinPool = (id: string) => {
      if (!account) { addToast("Connect Wallet", 'error'); return; }
      setIsJoining(true);
      const tx = new Transaction();
      // DÜZELTİLDİ: tx.pure.u64 kullanımı eklendi
      const [coin] = tx.splitCoins(tx.gas, [tx.pure.u64(ENTRY_FEE_MIST)]);
      // FIX: Random score generation is moved to on-chain using the Random Object (0x8)
      tx.moveCall({ target: `${PACKAGE_ID}::${MODULE_NAME}::join_room`, arguments: [tx.object(id), coin, tx.object('0x8')] });
      signAndExecute({ transaction: tx }, {
          onSuccess: () => { 
              playSound('coin');
              addToast("Joined! Score generated on-chain.", 'success'); 
              setIsJoining(false); 
              openPoolModal(id); 
              fetchPools(); 
          },
          onError: (e) => { addToast(e.message, 'error'); setIsJoining(false); }
      });
  };

  const makeDeposit = () => {
      if (!account || !selectedPool) return;
      setIsActionLoading(true);
      const tx = new Transaction();
      // DÜZELTİLDİ: tx.pure.u64 kullanımı eklendi
      const [coin] = tx.splitCoins(tx.gas, [tx.pure.u64(ENTRY_FEE_MIST)]);
      tx.moveCall({ target: `${PACKAGE_ID}::${MODULE_NAME}::make_payment`, arguments: [tx.object(selectedPool.id), coin] });
      signAndExecute({ transaction: tx }, {
          onSuccess: () => { 
              playSound('coin');
              addToast("Paid!", 'success'); 
              openPoolModal(selectedPool.id); 
              setIsActionLoading(false); 
          },
          onError: (e) => { addToast(e.message, 'error'); setIsActionLoading(false); }
      });
  };

  const triggerPayout = () => {
      if (!account || !selectedPool) return;
      setIsActionLoading(true);
      const tx = new Transaction();
      tx.moveCall({ target: `${PACKAGE_ID}::${MODULE_NAME}::trigger_distribution`, arguments: [tx.object(selectedPool.id)] });
      signAndExecute({ transaction: tx }, {
          onSuccess: () => { 
              playSound('success');
              addToast("Distributed!", 'success'); 
              openPoolModal(selectedPool.id); 
              setIsActionLoading(false); 
          },
          onError: (e) => { addToast(e.message, 'error'); setIsActionLoading(false); }
      });
  };

  // --- SEARCH & FILTER STATE ---
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all'|'active'|'full'>('all');

  // --- DASHBOARD & MARKET HELPERS ---
  // Market Stats
  const totalTVL = stats.pools.reduce((acc, p) => acc + parseFloat(p.balance || "0"), 0).toFixed(2);
  const uniquePlayers = new Set(stats.pools.flatMap(p => p.participants.map((part:any) => part.address))).size;
  const hotPool = [...stats.pools].sort((a,b) => parseFloat(b.balance || "0") - parseFloat(a.balance || "0"))[0];

  const filteredPools = stats.pools.filter(p => {
      const m1 = p.name.toLowerCase().includes(searchTerm.toLowerCase()) || p.id.includes(searchTerm);
      const m2 = filterStatus === 'all' ? true : (filterStatus === 'active' ? p.status === 'Active' : p.status === 'Full');
      return m1 && m2;
  });

  const myPools = stats.pools.filter(p => p.participants?.some((part:any) => part.address === account?.address));
  const totalSpent = (myPools.length * ENTRY_FEE_SUI).toFixed(2);
  const totalWins = stats.pools.filter(p => p.winners?.includes(account?.address)).length;

  // Calculate Leaderboard
  const winnerCounts: Record<string, number> = {};
  stats.pools.forEach(pool => {
      pool.winners?.forEach((w: string) => {
          winnerCounts[w] = (winnerCounts[w] || 0) + 1;
      });
  });
  const topWinners = Object.entries(winnerCounts)
      .map(([address, count]) => ({ address, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

  return (
    <div className="flex min-h-screen bg-[#0b0e11] text-textMain font-sans relative overflow-hidden">
      <div className="fixed-bg"></div>
      
      {/* TOASTS */}
      <div className="fixed bottom-5 right-5 z-[9999] space-y-2">
        <AnimatePresence>
          {toasts.map(toast => (
            <motion.div key={toast.id} initial={{ opacity: 0, x: 50 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }} className={`flex items-center gap-3 px-4 py-3 rounded-lg shadow-lg border backdrop-blur-md ${toast.type === 'success' ? 'bg-green/10 border-green/50 text-green' : 'border-red-500/50 bg-red-500/10 text-red-500'}`}>{toast.type === 'success' ? <CheckCircle size={18}/> : <Info size={18}/>}<span className="text-sm font-bold">{toast.msg}</span></motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* --- MODAL: POOL DETAIL --- */}
      <AnimatePresence>
        {(selectedPool || isModalLoading) && ( 
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[500] flex items-center justify-center bg-black/70 backdrop-blur-md p-4">
                <div className="bg-[#181a20]/95 backdrop-blur-xl w-full max-w-md rounded-2xl border border-white/10 shadow-2xl overflow-hidden">
                    {/* HEADER */}
                    <div className="p-6 border-b border-white/10 flex justify-between items-center bg-white/5">
                        <h2 className="text-xl font-bold text-white">{selectedPool?.name || "Loading Pool..."}</h2>
                        <div className="flex gap-2">
                            {isAdmin && selectedPool && <button onClick={() => deletePool(selectedPool.id)} className="p-2 hover:bg-red-500/20 text-red-500 rounded-full border border-red-500/20"><Trash2 size={18}/></button>}
                            <button onClick={() => setSelectedPool(null)} className="p-2 hover:bg-white/10 rounded-full"><X size={18}/></button>
                        </div>
                    </div>

                    {/* CONTENT */}
                    <div className="p-6 space-y-4">
                        {isModalLoading || !selectedPool ? ( 
                            <div className="py-10 text-center"><Loader2 size={30} className="animate-spin mx-auto text-primary"/></div>
                        ) : (
                            <>
                                <p className="text-sm text-white/70 bg-white/5 p-3 rounded-lg">{selectedPool.description || "No description provided."}</p>
                                
                                <div className="grid grid-cols-3 gap-2 text-center">
                                    <div className="bg-black/30 p-2 rounded border border-white/5"><span className="text-[10px] text-gray-400 block">BALANCE</span><span className="text-green font-bold">{selectedPool.balance}</span></div>
                                    <div className="bg-black/30 p-2 rounded border border-white/5"><span className="text-[10px] text-gray-400 block">ROUND</span><span className="text-primary font-bold">{selectedPool.currentRound}</span></div>
                                    <div className="bg-black/30 p-2 rounded border border-white/5"><span className="text-[10px] text-gray-400 block">USERS</span><span className="text-white font-bold">{selectedPool.participants.length}/{selectedPool.capacity}</span></div>
                                </div>

                                <div className="max-h-40 overflow-y-auto pr-1 space-y-1 custom-scrollbar">
                                    {selectedPool.participants.length === 0 ? (
                                        <p className="text-center text-sm text-gray-500 py-3">No participants yet.</p>
                                    ) : (
                                        selectedPool.participants.map((p: any, idx: number) => (
                                            <div key={idx} className={`flex justify-between items-center p-2 rounded border ${account?.address === p.address ? 'bg-primary/10 border-primary/30' : 'bg-white/5 border-white/5'}`}>
                                                <div className="flex items-center gap-2">
                                                    <div className="w-5 h-5 rounded-full bg-white/10 flex items-center justify-center text-[10px]">{idx+1}</div>
                                                    <span className="text-xs font-mono text-gray-400">{p.address.slice(0,6)}...</span>
                                                </div>
                                                <div className="text-right">
                                                    <span className="text-[10px] font-bold text-yellow-500 block">Score: {p.score}</span>
                                                    {selectedPool.paidThisRound.includes(p.address) ? <span className="text-[9px] text-green">PAID</span> : <span className="text-[9px] text-red-400">PENDING</span>}
                                                </div>
                                            </div>
                                        ))
                                    )}
                                </div>

                                {/* ACTIONS */}
                                <div className="pt-2 border-t border-white/5 flex flex-col gap-2">
                                    {!selectedPool.participants.some((p:any) => p.address === account?.address) ? (
                                        <button onClick={() => joinPool(selectedPool.id)} disabled={isJoining || selectedPool.participants.length >= selectedPool.capacity} className="w-full bg-green text-black font-bold py-3 rounded-xl hover:brightness-110 transition disabled:opacity-50">
                                            {isJoining ? <Loader2 className="animate-spin mx-auto"/> : "Join Pool (0.01 SUI)"}
                                        </button>
                                    ) : (
                                        <button onClick={makeDeposit} disabled={isActionLoading || selectedPool.paidThisRound.includes(account?.address)} className="w-full bg-primary text-white font-bold py-3 rounded-xl hover:brightness-110 transition disabled:opacity-50">
                                            {isActionLoading ? <Loader2 className="animate-spin mx-auto"/> : "Make Deposit"}
                                        </button>
                                    )}

                                    {isAdmin && (
                                        <button onClick={triggerPayout} disabled={isActionLoading} className="w-full bg-yellow-500/10 text-yellow-500 border border-yellow-500/30 font-bold py-2 rounded-xl hover:bg-yellow-500/20 transition text-xs">
                                            {isActionLoading ? <Loader2 size={14} className="animate-spin mx-auto"/> : "⚡ Admin: Trigger Payout"}
                                        </button>
                                    )}
                                </div>
                            </>
                        )}
                    </div>
                </div>
            </motion.div>
        )}
      </AnimatePresence>

      {/* SIDEBAR */}
      <aside className="w-64 bg-[#0b0e11]/90 backdrop-blur-xl border-r border-white/5 flex flex-col fixed h-full z-10">
        <div className="p-6 flex items-center gap-3 border-b border-white/5">
            <div className="relative w-12 h-12 flex-shrink-0">
                {/* Glowing Animation Layer */}
                <div className="absolute inset-0 bg-primary/60 rounded-full blur-md animate-pulse"></div>
                {/* Logo Image */}
                <img 
                    src="/trustloop-logo.png" 
                    alt="TrustLoop" 
                    className="relative w-full h-full rounded-full object-cover border-2 border-primary/50 bg-black/20" 
                />
            </div>
            <span className="text-lg font-bold text-white">TrustLoop</span>
        </div>
        <div className="flex-1 py-4 space-y-1">
            <button 
                onClick={() => setActiveTab('markets')}
                className={`w-full flex items-center gap-3 px-6 py-3 transition-colors ${activeTab === 'markets' ? 'text-white bg-white/5 border-r-2 border-primary' : 'text-gray-400 hover:bg-white/5 hover:text-white'}`}
            >
                <LayoutDashboard size={18}/> Markets
            </button>
            <button 
                onClick={() => setActiveTab('dashboard')}
                className={`w-full flex items-center gap-3 px-6 py-3 transition-colors ${activeTab === 'dashboard' ? 'text-white bg-white/5 border-r-2 border-primary' : 'text-gray-400 hover:bg-white/5 hover:text-white'}`}
            >
                <PieChart size={18}/> Dashboard
            </button>
        </div>
        {isAdmin && <div className="p-4 text-center"><span className="text-xs bg-green/10 text-green px-2 py-1 rounded border border-green/20">Admin Mode Active</span></div>}
      </aside>

      {/* MAIN */}
      <main className="ml-64 flex-1 p-8">
        <header className="flex justify-between items-center mb-8">
            <h1 className="text-2xl font-bold text-white">{activeTab === 'markets' ? 'Savings Pools' : 'My Dashboard'}</h1>
            <div className="flex items-center gap-4">
                {/* NOTIFICATION BELL */}
                <div className="relative">
                    <button onClick={() => setIsNotifOpen(!isNotifOpen)} className="p-2 bg-white/5 rounded-lg hover:bg-white/10 transition relative">
                        <Bell size={18} className="text-white"/>
                        {notifications.length > 0 && <span className="absolute top-1 right-1 w-2 h-2 bg-red-500 rounded-full"></span>}
                    </button>

                    {/* NOTIFICATION DROPDOWN */}
                    <AnimatePresence>
                        {isNotifOpen && (
                            <motion.div 
                                initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }}
                                className="absolute right-0 mt-2 w-80 bg-[#181a20] border border-white/10 rounded-xl shadow-2xl z-[100] overflow-hidden"
                            >
                                <div className="p-3 border-b border-white/5 flex justify-between items-center">
                                    <span className="text-sm font-bold text-white">Notifications</span>
                                    <button onClick={() => setNotifications([])} className="text-[10px] text-gray-400 hover:text-white">Clear All</button>
                                </div>
                                <div className="max-h-60 overflow-y-auto custom-scrollbar">
                                    {notifications.length === 0 ? (
                                        <p className="p-4 text-center text-xs text-gray-500">No notifications yet.</p>
                                    ) : (
                                        notifications.map(n => (
                                            <div key={n.id} className={`p-3 border-b border-white/5 flex gap-3 ${n.type === 'success' ? 'bg-green/5' : 'bg-red-500/5'}`}>
                                                {n.type === 'success' ? <CheckCircle size={14} className="text-green flex-shrink-0 mt-0.5"/> : <Info size={14} className="text-red-500 flex-shrink-0 mt-0.5"/>}
                                                <div>
                                                    <p className="text-xs text-white leading-tight">{n.msg}</p>
                                                    <span className="text-[10px] text-gray-500">{n.time}</span>
                                                </div>
                                            </div>
                                        ))
                                    )}
                                </div>
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>

                <button onClick={fetchPools} className="p-2 bg-white/5 rounded-lg hover:bg-white/10 transition"><RefreshCcw size={18} className="text-white"/></button>
                <ConnectButton className="!bg-white/10 !border !border-white/10 !text-white !rounded-xl !px-4 !py-2"/>
            </div>
        </header>

        {activeTab === 'dashboard' ? (
            <div className="space-y-8">
                {/* STATS CARDS */}
                {!account ? (
                    <div className="bg-yellow-500/10 border border-yellow-500/30 p-6 rounded-2xl text-yellow-500 text-center">
                        <Info className="mx-auto mb-2"/> Please connect your wallet to view your dashboard.
                    </div>
                ) : (
                    <>
                        <div className="grid grid-cols-3 gap-6">
                            {/* Card 1: Joined Pools */}
                            <div className="bg-[#181a20]/60 border border-white/10 p-5 rounded-2xl relative overflow-hidden group hover:border-blue-500/50 transition-colors">
                                <div className="absolute -right-6 -bottom-6 text-blue-500/10 group-hover:text-blue-500/20 transition-colors transform rotate-12"><LayoutDashboard size={100}/></div>
                                <div className="relative z-10">
                                    <p className="text-gray-400 text-xs font-bold uppercase tracking-wider mb-1">Joined Pools</p>
                                    <h3 className="text-3xl font-black text-blue-500 tracking-tight">{myPools.length}</h3>
                                </div>
                            </div>

                            {/* Card 2: Total Spent */}
                            <div className="bg-[#181a20]/60 border border-white/10 p-5 rounded-2xl relative overflow-hidden group hover:border-green/50 transition-colors">
                                <div className="absolute -right-6 -bottom-6 text-green/10 group-hover:text-green/20 transition-colors transform rotate-12"><Wallet size={100}/></div>
                                <div className="relative z-10">
                                    <p className="text-gray-400 text-xs font-bold uppercase tracking-wider mb-1">Total Spent</p>
                                    <h3 className="text-3xl font-black text-green tracking-tight">{totalSpent} <span className="text-lg font-medium text-white/50">SUI</span></h3>
                                </div>
                            </div>

                            {/* Card 3: Wins */}
                            <div className="bg-[#181a20]/60 border border-white/10 p-5 rounded-2xl relative overflow-hidden group hover:border-yellow-500/50 transition-colors">
                                <div className="absolute -right-6 -bottom-6 text-yellow-500/10 group-hover:text-yellow-500/20 transition-colors transform rotate-12"><Trophy size={100}/></div>
                                <div className="relative z-10">
                                    <p className="text-gray-400 text-xs font-bold uppercase tracking-wider mb-1">Wins</p>
                                    <h3 className="text-3xl font-black text-yellow-500 tracking-tight">{totalWins}</h3>
                                </div>
                            </div>
                        </div>

                        <div className="grid grid-cols-12 gap-6">
                            {/* MY POOLS LIST */}
                            <div className="col-span-7 bg-[#181a20]/80 border border-white/10 rounded-2xl overflow-hidden h-fit">
                                <div className="p-6 border-b border-white/5"><h3 className="font-bold text-white">My Active Participations</h3></div>
                                <table className="w-full text-left">
                                    <thead className="bg-white/5 text-xs text-gray-400 uppercase">
                                        <tr><th className="pl-6 py-4">Name</th><th>My Score</th><th>Status</th><th className="pr-6 text-right">Action</th></tr>
                                    </thead>
                                    <tbody className="text-sm text-white">
                                        {myPools.length === 0 ? (
                                            <tr><td colSpan={4} className="text-center py-10 text-gray-500">You haven't joined any pools yet.</td></tr>
                                        ) : (
                                            myPools.map(pool => {
                                                const myScore = pool.participants.find((p:any) => p.address === account.address)?.score;
                                                return (
                                                    <tr key={pool.id} className="border-b border-white/5 hover:bg-white/5 transition">
                                                        <td className="pl-6 py-4 font-bold">{pool.name}</td>
                                                        <td className="py-4 text-yellow-500 font-mono">{myScore}</td>
                                                        <td className="py-4"><span className={`px-2 py-1 rounded text-xs font-bold ${pool.status === 'Full' ? 'bg-red-500/20 text-red-500' : 'bg-green/20 text-green'}`}>{pool.status}</span></td>
                                                        <td className="pr-6 py-4 text-right"><button onClick={() => openPoolModal(pool.id)} className="border border-white/10 hover:bg-white/10 px-4 py-2 rounded-lg transition text-xs">View</button></td>
                                                    </tr>
                                                )
                                            })
                                        )}
                                    </tbody>
                                </table>
                            </div>

                            {/* LEADERBOARD */}
                            <div className="col-span-5 bg-[#181a20]/80 border border-white/10 rounded-2xl overflow-hidden h-fit">
                                <div className="p-6 border-b border-white/5 flex items-center gap-2">
                                    <Medal size={18} className="text-yellow-500"/>
                                    <h3 className="font-bold text-white">Top Winners</h3>
                                </div>
                                <div className="p-2">
                                    {topWinners.length === 0 ? (
                                        <p className="text-center text-xs text-gray-500 py-8">No winners yet.</p>
                                    ) : (
                                        topWinners.map((w, idx) => (
                                            <div key={idx} className="flex items-center justify-between p-3 rounded hover:bg-white/5 transition border-b border-white/5 last:border-0">
                                                <div className="flex items-center gap-3">
                                                    <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${idx === 0 ? 'bg-yellow-500 text-black' : idx === 1 ? 'bg-gray-300 text-black' : idx === 2 ? 'bg-orange-700 text-white' : 'bg-white/10 text-white'}`}>
                                                        {idx + 1}
                                                    </div>
                                                    <span className="text-sm font-mono text-gray-300">{w.address.slice(0, 6)}...{w.address.slice(-4)}</span>
                                                </div>
                                                <div className="flex items-center gap-1">
                                                    <Trophy size={12} className="text-yellow-500"/>
                                                    <span className="text-sm font-bold text-white">{w.count}</span>
                                                </div>
                                            </div>
                                        ))
                                    )}
                                </div>
                            </div>
                        </div>
                    </>
                )}
            </div>
        ) : (
            // MARKETS VIEW
            <div className="grid grid-cols-12 gap-6">
                {/* LEFT: ADMIN PANEL & JOIN */}
                <div className="col-span-4 space-y-6">
                    {isAdmin ? (
                        <div className="bg-[#181a20]/80 border border-white/10 rounded-2xl p-6">
                            <h3 className="text-white font-bold mb-4 flex items-center gap-2"><ShieldCheck size={16} className="text-primary"/> Create Pool</h3>
                            <div className="space-y-3">
                                <input type="text" className="w-full bg-black/40 border border-white/10 rounded-lg p-3 text-white text-sm focus:border-primary outline-none" placeholder="Pool Name" value={poolNameInput} onChange={handlePoolNameChange} />
                                <input type="number" className="w-full bg-black/40 border border-white/10 rounded-lg p-3 text-white text-sm focus:border-primary outline-none" placeholder="Capacity (e.g. 5)" value={poolCapacity} onChange={e => setPoolCapacity(parseInt(e.target.value))} />
                                <textarea className="w-full bg-black/40 border border-white/10 rounded-lg p-3 text-white text-sm focus:border-primary outline-none h-20 resize-none" placeholder="Description" value={poolDescInput} onChange={e => setPoolDescInput(e.target.value)} />
                                <button onClick={createRoom} disabled={isCreating} className="w-full bg-primary text-white font-bold py-3 rounded-lg hover:brightness-110 transition disabled:opacity-50">{isCreating ? <Loader2 className="animate-spin mx-auto"/> : "Create"}</button>
                            </div>
                        </div>
                    ) : (
                        <div className="bg-white/5 border border-white/10 rounded-2xl p-6 text-center">
                            <Lock size={24} className="mx-auto text-gray-500 mb-2"/>
                            <p className="text-sm text-gray-400">Only admins can create pools.</p>
                        </div>
                    )}

                    <div className="bg-[#181a20]/80 border border-white/10 rounded-2xl p-6">
                        <h3 className="text-white font-bold mb-4">Quick Join</h3>
                        <div className="flex gap-2">
                            <input type="text" className="flex-1 bg-black/40 border border-white/10 rounded-lg p-3 text-white text-sm font-mono focus:border-primary outline-none" placeholder="Pool ID (0x...)" value={joinId} onChange={e => setJoinId(e.target.value)} />
                            <button onClick={() => joinPool(joinId)} className="bg-white/10 hover:bg-white/20 text-white px-4 rounded-lg transition font-bold">Join</button>
                        </div>
                    </div>
                </div>

                                        {/* RIGHT: MARKET LIST */}
                                        <div className="col-span-8 space-y-6">
                                            
                                            {/* 0. HERO SLOGAN SECTION */}
                                            <div className="mb-2">
                                                <h2 className="text-4xl font-bold text-white mb-2 tracking-tight">Save Together, <span className="text-primary">Win Together.</span></h2>
                                                <p className="text-gray-400 max-w-xl leading-relaxed">
                                                    Join decentralized savings pools, secure your SUI, and stand a chance to win the pot every round. 
                                                    Fair, transparent, and on-chain.
                                                </p>
                                            </div>
                            
                                                            {/* 1. MARKET STATS ROW */}
                                                            <div className="grid grid-cols-3 gap-4">
                                                                {/* Card 1: TVL */}
                                                                <div className="bg-[#181a20]/60 border border-white/10 p-5 rounded-2xl relative overflow-hidden group hover:border-primary/50 transition-colors">
                                                                    <div className="absolute -right-6 -bottom-6 text-primary/10 group-hover:text-primary/20 transition-colors transform rotate-12"><Coins size={100}/></div>
                                                                    <div className="relative z-10">
                                                                        <p className="text-gray-400 text-xs font-bold uppercase tracking-wider mb-1">Total Value Locked</p>
                                                                        <h3 className="text-3xl font-black text-primary tracking-tight">{totalTVL} <span className="text-lg font-medium text-white/50">SUI</span></h3>
                                                                    </div>
                                                                </div>
                                            
                                                                {/* Card 2: Active Players */}
                                                                <div className="bg-[#181a20]/60 border border-white/10 p-5 rounded-2xl relative overflow-hidden group hover:border-blue-500/50 transition-colors">
                                                                    <div className="absolute -right-6 -bottom-6 text-blue-500/10 group-hover:text-blue-500/20 transition-colors transform rotate-12"><Users size={100}/></div>
                                                                    <div className="relative z-10">
                                                                        <p className="text-gray-400 text-xs font-bold uppercase tracking-wider mb-1">Active Players</p>
                                                                        <h3 className="text-3xl font-black text-blue-500 tracking-tight">{uniquePlayers}</h3>
                                                                    </div>
                                                                </div>
                                            
                                                                {/* Card 3: Total Pools */}
                                                                <div className="bg-[#181a20]/60 border border-white/10 p-5 rounded-2xl relative overflow-hidden group hover:border-green/50 transition-colors">
                                                                    <div className="absolute -right-6 -bottom-6 text-green/10 group-hover:text-green/20 transition-colors transform rotate-12"><TrendingUp size={100}/></div>
                                                                    <div className="relative z-10">
                                                                        <p className="text-gray-400 text-xs font-bold uppercase tracking-wider mb-1">Total Pools</p>
                                                                        <h3 className="text-3xl font-black text-green tracking-tight">{stats.pools.length}</h3>
                                                                    </div>
                                                                </div>
                                                            </div>                                {/* 2. HOT POOL BANNER */}
                                {hotPool && parseFloat(hotPool.balance || "0") > 0 && (
                                    <div className="relative bg-gradient-to-r from-yellow-600/20 to-orange-600/20 border border-orange-500/30 rounded-2xl p-6 overflow-hidden">
                                        <div className="absolute top-0 right-0 p-4"><Flame className="text-orange-500 animate-pulse" size={32}/></div>
                                        <div className="relative z-10">
                                            <div className="flex items-center gap-2 mb-2">
                                                <span className="bg-orange-500 text-black text-[10px] font-bold px-2 py-0.5 rounded uppercase">Hot 🔥</span>
                                                <span className="text-orange-400 text-xs font-mono">Highest Volume</span>
                                            </div>
                                            <h3 className="text-2xl font-bold text-white mb-1">{hotPool.name}</h3>
                                            <p className="text-sm text-gray-400 mb-4 max-w-md truncate">{hotPool.description}</p>
                                            <div className="flex items-center gap-6">
                                                <div><span className="text-xs text-gray-400 block">Current Pot</span><span className="text-xl font-bold text-white">{hotPool.balance} SUI</span></div>
                                                <div><span className="text-xs text-gray-400 block">Participants</span><span className="text-xl font-bold text-white">{hotPool.participants.length}/{hotPool.capacity}</span></div>
                                                <button onClick={() => openPoolModal(hotPool.id)} className="bg-white text-black font-bold px-6 py-2 rounded-lg hover:scale-105 transition flex items-center gap-2 text-sm">
                                                    View Details <ArrowUpRight size={16}/>
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                )}
                
                                {/* 3. FILTERS & TABLE */}
                                <div className="bg-[#181a20]/80 border border-white/10 rounded-2xl overflow-hidden flex flex-col">
                                    {/* Toolbar */}
                                    <div className="p-4 border-b border-white/5 flex justify-between items-center gap-4">
                                        <div className="relative flex-1 max-w-md">
                                            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500"/>
                                            <input 
                                                type="text" 
                                                placeholder="Search pools..." 
                                                value={searchTerm}
                                                onChange={(e) => setSearchTerm(e.target.value)}
                                                className="w-full bg-black/40 border border-white/10 rounded-lg pl-10 pr-4 py-2 text-sm text-white focus:border-primary outline-none"
                                            />
                                        </div>
                                        <div className="flex items-center gap-2 bg-black/40 p-1 rounded-lg border border-white/10">
                                            {['all', 'active', 'full'].map(status => (
                                                <button 
                                                    key={status}
                                                    onClick={() => setFilterStatus(status as any)}
                                                    className={`px-3 py-1.5 rounded-md text-xs font-bold capitalize transition ${filterStatus === status ? 'bg-white/10 text-white' : 'text-gray-500 hover:text-gray-300'}`}
                                                >
                                                    {status}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                
                                    {/* Table */}
                                    <table className="w-full text-left">
                                        <thead className="bg-white/5 text-xs text-gray-400 uppercase">
                                            <tr><th className="pl-6 py-4">Name</th><th>Balance</th><th>Fee</th><th>Status</th><th className="pr-6 text-right">Action</th></tr>
                                        </thead>
                                        <tbody className="text-sm text-white">
                                            {stats.loading ? (
                                                <tr><td colSpan={5} className="text-center py-10"><Loader2 className="animate-spin mx-auto text-primary"/></td></tr>
                                            ) : filteredPools.length === 0 ? (
                                                <tr><td colSpan={5} className="text-center py-10 text-gray-500">No pools found matching your criteria.</td></tr>
                                            ) : (
                                                filteredPools.map(pool => (
                                                    <tr key={pool.id} className="border-b border-white/5 hover:bg-white/5 transition group">
                                                        <td className="pl-6 py-4 font-bold flex flex-col">
                                                            <span>{pool.name}</span>
                                                            <span className="text-[10px] text-gray-500 font-normal">{pool.participants.length} / {pool.capacity} Users</span>
                                                        </td>
                                                        <td className="py-4 text-white font-mono font-bold">{pool.balance || '0.00'} SUI</td>
                                                        <td className="py-4 text-green font-mono text-xs">{pool.fee}</td>
                                                        <td className="py-4"><span className={`px-2 py-1 rounded text-[10px] font-bold uppercase tracking-wider ${pool.status === 'Full' ? 'bg-red-500/10 text-red-500 border border-red-500/20' : 'bg-green/10 text-green border border-green/20'}`}>{pool.status}</span></td>
                                                        <td className="pr-6 py-4 text-right">
                                                            <button onClick={() => openPoolModal(pool.id)} className="border border-white/10 hover:bg-white text-white hover:text-black px-4 py-2 rounded-lg transition text-xs font-bold">
                                                                View
                                                            </button>
                                                        </td>
                                                    </tr>
                                                ))
                                            )}
                                        </tbody>
                                    </table>
                                </div>
                            </div>            </div>
        )}
      </main>

      {/* NEWS TICKER (FIXED BOTTOM) */}
      <div className="fixed bottom-0 left-0 w-full bg-[#0b0e11]/90 backdrop-blur-md border-t border-white/10 h-8 flex items-center z-40 overflow-hidden pointer-events-none">
        <div className="bg-primary px-3 h-full flex items-center justify-center z-50 shadow-xl">
            <span className="text-[10px] font-bold text-white uppercase tracking-wider">Live Market</span>
        </div>
        <motion.div 
            className="flex gap-12 pl-4 whitespace-nowrap"
            animate={{ x: [0, -1000] }}
            transition={{ repeat: Infinity, duration: 30, ease: "linear" }}
        >
            {[
                "🚀 SUI Network daily transactions surpass 10M, setting a new record.",
                "💎 TrustLoop TVL increases by 12% in the last 24 hours.",
                "📉 Bitcoin (BTC) facing resistance at $98,500 level.",
                "🔥 Pool #0x4a...2b just distributed a massive 500 SUI prize pot!",
                "👀 Whale Alert: 1.2M SUI transferred from unknown wallet to TrustLoop.",
                "🟢 Ethereum (ETH) gas fees hit yearly low, boosting DeFi activity.",
                "⚡ New 'Flash Pools' coming soon to TrustLoop - Stay tuned!",
                "🐂 Bull Market confirmed? Analysts predict SUI to hit $5.00 by Q4."
            ].map((news, i) => (
                <div key={i} className="flex items-center gap-2 text-xs text-gray-400 font-mono">
                    <span className="text-green/80">●</span>
                    {news}
                </div>
            ))}
        </motion.div>
      </div>

    </div>
  );
}

export default App;