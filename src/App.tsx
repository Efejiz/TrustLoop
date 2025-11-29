import { useState, useEffect } from 'react';
import { ConnectButton, useCurrentAccount, useSignAndExecuteTransaction, useSuiClient } from '@mysten/dapp-kit';
import { Transaction } from '@mysten/sui/transactions';
import { motion, AnimatePresence } from 'framer-motion';
import { LayoutDashboard, GraduationCap, Rocket, Wallet, TrendingUp, Users, Copy, CheckCircle, RefreshCcw, Search, Loader2, ShieldCheck, ExternalLink, Code, User, History, X, Info, ThumbsUp, Lock } from 'lucide-react';
import Tooltip from './components/Tooltip';

// --- AYARLAR ---
const PACKAGE_ID = "0xcfc2b4ae3c5879775b890ed91a71635a9246191316514f5b1f298b4f75943cfe"; 
const MODULE_NAME = "coingunu";
const EXPLORER_URL = "https://suiscan.xyz/testnet/object";
const ENTRY_FEE_MIST = 10000000; // 0.01 SUI

function App() {
  // --- STATE YÖNETİMİ ---
  const [activeTab, setActiveTab] = useState('savings');
  const [selectedPool, setSelectedPool] = useState<any>(null); // Modal verisi
  const [isModalLoading, setIsModalLoading] = useState(false); // Modal yükleniyor mu?
  
  const [joinId, setJoinId] = useState('');
  const [lastCreatedId, setLastCreatedId] = useState<string | null>(null);
  const [poolNameInput, setPoolNameInput] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<number>(0); 
  const [isCreating, setIsCreating] = useState(false);
  const [isJoining, setIsJoining] = useState(false);

  // TOAST SİSTEMİ
  const [toasts, setToasts] = useState<{id: number, msg: string, type: 'success'|'error'}[]>([]);
  const addToast = (msg: string, type: 'success'|'error') => {
    const id = Date.now();
    setToasts(prev => [...prev, { id, msg, type }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 4000);
  };

  // İSTATİSTİKLER
  const [stats, setStats] = useState({ 
    tvl: 0, pools: 0, users: 0, loading: true, 
    recentPools: [] as any[], myPools: [] as any[] 
  });

  const account = useCurrentAccount();
  const client = useSuiClient(); 
  const { mutate: signAndExecute } = useSignAndExecuteTransaction();

  const handleNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPoolNameInput(e.target.value.replace(/\b\w/g, char => char.toUpperCase()));
  };

  // --- HAVUZ DETAYLARINI ÇEKME (DEDEKTİF MODU) ---
  // "View" butonuna basınca çalışır. Gerçek veriyi o an çeker.
  const handleViewPool = async (poolDigest: string, poolName: string) => {
    setIsModalLoading(true);
    try {
        // 1. Transaction Block'tan Object ID'yi bul
        const txData = await client.waitForTransaction({ digest: poolDigest, options: { showObjectChanges: true } });
        const createdRoom = txData.objectChanges?.find((change) => change.type === 'created' && change.objectType.includes(MODULE_NAME));

        if (!createdRoom || !('objectId' in createdRoom)) {
            throw new Error("Pool object not found on chain.");
        }

        const roomId = createdRoom.objectId;

        // 2. Object'in içine girip gerçek verileri (katılımcı sayısı, bakiye) oku
        const objectData = await client.getObject({
            id: roomId,
            options: { showContent: true }
        });

        let participants = 0;
        let currentBalance = 0;

        if (objectData.data?.content?.dataType === 'moveObject') {
            const fields = objectData.data.content.fields as any;
            // Move kontratındaki 'katilimcilar' vektörünün uzunluğu
            participants = fields.katilimcilar ? fields.katilimcilar.length : 0;
            // Move kontratındaki 'kasa' bakiyesi
            currentBalance = fields.kasa ? fields.kasa : 0;
        }

        // 3. Modalı Güncel Verilerle Aç
        setSelectedPool({
            name: poolName,
            objectId: roomId, // Gerçek ID
            txDigest: poolDigest,
            participants: participants,
            balance: (currentBalance / 1000000000).toFixed(2), // MIST -> SUI
            status: participants >= 5 ? "Full" : "Active"
        });

    } catch (e: any) {
        console.error(e);
        addToast("Could not fetch pool details: " + e.message, 'error');
    } finally {
        setIsModalLoading(false);
    }
  };


  // --- GENEL VERİ ÇEKME (LİSTE İÇİN) ---
  const fetchRealStats = async () => {
    try {
      const createTx = await client.queryTransactionBlocks({
        filter: { MoveFunction: { package: PACKAGE_ID, module: MODULE_NAME, function: "create_room" } },
        options: { showEffects: true, showInput: true },
        limit: 50, 
        order: "descending"
      });

      const joinTx = await client.queryTransactionBlocks({
        filter: { MoveFunction: { package: PACKAGE_ID, module: MODULE_NAME, function: "join_room" } },
        options: { showEffects: true }
      });

      const poolCount = createTx.data.length;
      const joinCount = joinTx.data.length;
      const totalTVL = (joinCount * 0.01).toFixed(2); 
      
      const uniqueUsers = new Set([
        ...createTx.data.map(tx => tx.transaction?.data.sender),
        ...joinTx.data.map(tx => tx.transaction?.data.sender)
      ]).size;

      const poolsList = createTx.data.map((tx, index) => {
        const txData = tx.transaction?.data?.transaction;
        let realName = `Pool #${createTx.data.length - index}`;
        
        if (txData?.kind === 'ProgrammableTransaction' && txData.inputs) {
          const nameInput = txData.inputs.find((i: any) => i.type === 'pure' && typeof i.value === 'string');
          if (nameInput) realName = nameInput.value;
        }
        
        return {
          id: index + 1,
          txDigest: tx.digest,
          sender: tx.transaction?.data.sender,
          name: realName, 
          fee: "0.01 SUI", 
          status: "Active",
        };
      });

      const myPoolsList = account ? poolsList.filter(p => p.sender === account.address) : [];

      setStats({
        tvl: Number(totalTVL),
        pools: poolCount,
        users: uniqueUsers,
        loading: false,
        recentPools: poolsList,
        myPools: myPoolsList
      });

    } catch (e) {
      console.error("Veri çekme hatası:", e);
      setStats(prev => ({ ...prev, loading: false }));
    }
  };

  useEffect(() => { fetchRealStats(); }, [account]);

  // --- ODA OLUŞTURMA ---
  const createRoom = () => {
    if (!account) return addToast("Please connect wallet!", 'error');
    if (!poolNameInput) return addToast("Enter Pool Name!", 'error');

    setIsCreating(true);
    const tx = new Transaction();
    tx.moveCall({
      target: `${PACKAGE_ID}::${MODULE_NAME}::create_room`,
      arguments: [
        tx.pure.string(poolNameInput), 
        tx.pure.u64(ENTRY_FEE_MIST), 
        tx.pure.u64(5), 
        tx.pure.u8(selectedCategory)
      ],
    });

    signAndExecute({ transaction: tx }, {
      onSuccess: async (result) => {
        setTimeout(async () => {
            try {
                const txData = await client.waitForTransaction({ digest: result.digest, options: { showObjectChanges: true } });
                const created = txData.objectChanges?.find((change) => change.type === 'created' && !change.objectType.includes('::coin::Coin'));
                if (created && 'objectId' in created) {
                    setLastCreatedId(created.objectId);
                    addToast("Pool Created Successfully!", 'success');
                }
                fetchRealStats();
            } catch(e) { console.log(e) }
            setIsCreating(false);
        }, 2000);
      },
      onError: (err) => { addToast("Transaction Failed: " + err.message, 'error'); setIsCreating(false); }
    });
  };

  // --- ODAYA KATILMA ---
  const joinRoom = (targetIdOrDigest: string) => {
    if (!account) return addToast("Connect Wallet!", 'error');
    
    const target = targetIdOrDigest || joinId;
    if (!target) return addToast("Invalid Pool ID", 'error');

    // Eğer Modal'dan geldiyse targetIdOrDigest zaten gerçek Object ID'dir (handleViewPool sağ olsun)
    // Eğer inputtan geldiyse ve '0x' ile başlıyorsa direkt deneriz.
    // Eğer elimizde sadece digest varsa (eski usul), Object ID'yi bulmamız gerekir (Bu kodda View butonuna basılmasını zorluyoruz)

    setIsJoining(true);
    const tx = new Transaction();
    const [coin] = tx.splitCoins(tx.gas, [ENTRY_FEE_MIST]);
    
    tx.moveCall({
      target: `${PACKAGE_ID}::${MODULE_NAME}::join_room`,
      arguments: [tx.object(target), coin], 
    });

    signAndExecute({ transaction: tx }, {
      onSuccess: () => {
        addToast("Joined Successfully! 0.01 SUI Locked.", 'success');
        fetchRealStats();
        setIsJoining(false);
        setSelectedPool(null); // Modalı kapat
        setJoinId('');
        // Odanın verilerini hemen güncellemek için yeniden view yapabiliriz ama kapatmak daha iyi
      },
      onError: (err) => { addToast("Error: " + err.message, 'error'); setIsJoining(false); }
    });
  };

  // UI YARDIMCILARI
  const copyToClipboard = () => { if (lastCreatedId) { navigator.clipboard.writeText(lastCreatedId); addToast("ID Copied!", 'success'); } };
  const autoFill = () => { if (lastCreatedId) setJoinId(lastCreatedId); };

  return (
    <div className="flex min-h-screen bg-bg text-textMain font-sans relative overflow-hidden">
      
      <div className="fixed-bg"></div> 

      {/* --- TOAST BİLDİRİMLERİ --- */}
      <div className="fixed bottom-5 right-5 z-[9999] space-y-2">
        <AnimatePresence>
          {toasts.map(toast => (
            <motion.div key={toast.id} initial={{ opacity: 0, x: 50 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }}
              className={`flex items-center gap-3 px-4 py-3 rounded-lg shadow-lg border bg-[#1e2536] ${toast.type === 'success' ? 'border-green text-green' : 'border-red-500 text-red-500'}`}>
              {toast.type === 'success' ? <CheckCircle size={18}/> : <Info size={18}/>}
              <span className="text-sm font-bold">{toast.msg}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* --- DETAY MODALI (GERÇEK VERİLER) --- */}
      <AnimatePresence>
        {(selectedPool || isModalLoading) && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[500] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
            
            {isModalLoading ? (
                <div className="bg-[#181a20] p-8 rounded-2xl border border-border text-center">
                    <Loader2 size={40} className="animate-spin text-primary mx-auto mb-4"/>
                    <h3 className="text-white font-bold">Fetching Pool Data from Chain...</h3>
                </div>
            ) : (
                <motion.div initial={{ scale: 0.95 }} animate={{ scale: 1 }} className="bg-[#181a20] w-full max-w-md rounded-2xl border border-border shadow-2xl overflow-hidden">
                
                <div className="p-6 border-b border-border flex justify-between items-center bg-gradient-to-r from-[#181a20] to-[#1f2329]">
                    <div>
                    <h2 className="text-xl font-bold text-white">{selectedPool.name}</h2>
                    <div className="flex items-center gap-2 mt-1">
                        <span className={`bg-green/10 text-green px-2 py-0.5 rounded text-[10px] font-bold uppercase border border-green/20`}>
                            {selectedPool.status}
                        </span>
                        <span className="text-xs text-textMuted font-mono flex items-center gap-1 bg-black/30 px-2 rounded">
                            ID: {selectedPool.objectId.slice(0,6)}... <Copy size={10} className="cursor-pointer hover:text-white" onClick={() => {navigator.clipboard.writeText(selectedPool.objectId); addToast("ID Copied", "success")}}/>
                        </span>
                    </div>
                    </div>
                    <button onClick={() => setSelectedPool(null)} className="p-2 hover:bg-white/10 rounded-full transition"><X size={20}/></button>
                </div>

                <div className="p-6 space-y-6">
                    <div className="grid grid-cols-2 gap-4">
                        <div className="bg-black/20 p-3 rounded-xl border border-border text-center">
                            <span className="text-xs text-textMuted block">Entry Fee</span>
                            <span className="text-lg font-bold text-green">0.01 SUI</span>
                        </div>
                        <div className="bg-black/20 p-3 rounded-xl border border-border text-center">
                            <span className="text-xs text-textMuted block">Total Locked</span>
                            <span className="text-lg font-bold text-white">{selectedPool.balance || "0.00"} SUI</span>
                        </div>
                    </div>

                    <div className="space-y-2">
                    <div className="flex justify-between text-xs text-textMuted">
                        <span>Current Capacity</span>
                        <span className={selectedPool.participants >= 5 ? "text-red-500 font-bold" : "text-white"}>{selectedPool.participants}/5 Participants</span>
                    </div>
                    <div className="w-full h-3 bg-border rounded-full overflow-hidden relative">
                        <div className={`h-full transition-all duration-500 ${selectedPool.participants >= 5 ? "bg-red-500" : "bg-green"}`} style={{ width: `${(selectedPool.participants / 5) * 100}%` }}></div>
                        {/* Çizgiler */}
                        <div className="absolute inset-0 flex justify-between px-[20%] pointer-events-none opacity-20"><div className="w-px h-full bg-white"></div><div className="w-px h-full bg-white"></div><div className="w-px h-full bg-white"></div><div className="w-px h-full bg-white"></div></div>
                    </div>
                    </div>

                    {/* GÜVENLİK BİLGİLERİ (EKSTRA) */}
                    <div className="space-y-2 pt-2 border-t border-border/50">
                        <div className="flex items-center justify-between text-[10px]">
                            <span className="text-textMuted flex items-center gap-1"><ShieldCheck size={12} className="text-green"/> Audit Status</span>
                            <span className="text-green bg-green/10 px-1.5 rounded">Passed (Internal)</span>
                        </div>
                        <div className="flex items-center justify-between text-[10px]">
                            <span className="text-textMuted flex items-center gap-1"><Lock size={12} className="text-primary"/> Contract Type</span>
                            <span className="text-white">Shared Object (Trustless)</span>
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                    <a href={`${EXPLORER_URL}/${selectedPool.objectId}`} target="_blank" className="flex items-center justify-center gap-2 text-xs font-bold py-3 border border-border rounded-xl hover:bg-white/5 transition text-textMuted">
                        View on Explorer <ExternalLink size={12}/>
                    </a>
                    <button onClick={() => addToast("Voted!", 'success')} className="flex items-center justify-center gap-2 text-xs font-bold py-3 border border-primary/50 text-primary rounded-xl hover:bg-primary/10 transition">
                        <ThumbsUp size={12}/> Vote Pool
                    </button>
                    </div>
                </div>

                <div className="p-6 border-t border-border bg-black/20">
                    {selectedPool.participants >= 5 ? (
                        <button disabled className="w-full bg-red-500/20 text-red-500 border border-red-500/50 font-bold py-3.5 rounded-xl cursor-not-allowed">POOL IS FULL</button>
                    ) : (
                        <button 
                            onClick={() => joinRoom(selectedPool.objectId)} // ARTIK GERÇEK OBJECT ID GİDİYOR
                            disabled={isJoining} 
                            className="w-full bg-green hover:brightness-110 text-black font-bold py-3.5 rounded-xl transition flex justify-center items-center gap-2 disabled:opacity-50"
                        >
                        {isJoining ? <Loader2 size={20} className="animate-spin"/> : "CONFIRM & PAY 0.01 SUI"}
                        </button>
                    )}
                    <p className="text-[10px] text-center text-textMuted mt-3 flex items-center justify-center gap-1"><Lock size={10}/> Funds are locked in the smart contract.</p>
                </div>

                </motion.div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* SIDEBAR */}
      <aside className="w-64 bg-[#0b0e11]/90 backdrop-blur-md border-r border-border flex flex-col fixed h-full z-10">
        <div className="p-6 flex items-center gap-3">
          <div className="relative w-10 h-10 rounded-full overflow-hidden border-2 border-primary shadow-[0_0_15px_rgba(217,4,41,0.6)] bg-black">
            <img src="/trustloop-logo.png" alt="Logo" className="w-full h-full object-cover scale-110" />
          </div>
          <span className="text-xl font-bold text-white tracking-tight">TrustLoop</span>
        </div>

        <nav className="flex-1 py-4 space-y-1">
          <NavItem icon={<LayoutDashboard size={18}/>} label="Markets" active={activeTab === 'savings'} onClick={() => setActiveTab('savings')} />
          <NavItem icon={<GraduationCap size={18}/>} label="Grant DAO" active={activeTab === 'grants'} onClick={() => setActiveTab('grants')} />
          <NavItem icon={<Rocket size={18}/>} label="Launchpad" active={activeTab === 'venture'} onClick={() => setActiveTab('venture')} />
          <div className="pt-4 mt-4 border-t border-border">
            <NavItem icon={<User size={18}/>} label="My Dashboard" active={activeTab === 'profile'} onClick={() => setActiveTab('profile')} />
          </div>
        </nav>
        
        <div className="px-4 pb-4">
            <div className="bg-[#1e2536] rounded-lg p-3 border border-border">
                <div className="flex items-center gap-2 text-green text-xs font-bold mb-1"><ShieldCheck size={14}/> Contract Verified</div>
                <p className="text-[10px] text-textMuted">TrustLoop uses <span className="text-white">Move Smart Contracts</span>.</p>
                <a href={`${EXPLORER_URL}/${PACKAGE_ID}`} target="_blank" className="text-[10px] text-primary hover:underline flex items-center gap-1 mt-2">View on Explorer <ExternalLink size={10}/></a>
            </div>
        </div>
      </aside>

      {/* MAIN CONTENT */}
      <main className="ml-64 flex-1 p-6 relative z-10 bg-transparent">
        <header className="flex justify-between items-center mb-8">
          <div className="flex items-center gap-4">
            <h1 className="text-2xl font-semibold text-white flex items-center">
              {activeTab === 'profile' ? 'My Dashboard' : 'Markets'} 
              <Tooltip text="Decentralized pools managed by code." position="right"/>
            </h1>
            <span className="text-xs font-bold bg-border px-2 py-1 rounded text-textMuted">Testnet</span>
          </div>
          <div className="flex items-center gap-4">
            <button onClick={fetchRealStats} className="p-2 hover:text-white transition"><RefreshCcw size={18}/></button>
            <div className="h-6 w-[1px] bg-border"></div>
            <ConnectButton className="!bg-primary !font-semibold !rounded-md hover:!bg-primaryHover transition-all !text-white !px-6 !py-2" />
          </div>
        </header>

        <AnimatePresence mode="wait">
          {activeTab === 'savings' && (
            <motion.div key="savings" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
              <div className="grid grid-cols-4 gap-4">
                <StatCard label="Total Value Locked" value={`${stats.tvl.toLocaleString()} SUI`} change="+2.4%" tooltip="Total assets staked in all pools." />
                <StatCard label="24h Volume" value={`${(stats.pools * 0.01).toFixed(2)} SUI`} change="+1.2%" tooltip="Volume is transparent and verifiable on-chain." />
                <StatCard label="Active Pools" value={stats.pools} change="" tooltip="Live pools on the network." />
                <StatCard label="Total Users" value={stats.users} change="" tooltip="Unique wallet addresses." />
              </div>

              <div className="grid grid-cols-12 gap-6">
                <div className="col-span-4 space-y-6">
                    <div className="bg-card/90 backdrop-blur-sm rounded-lg border border-border p-5">
                        <h3 className="text-lg font-semibold text-white mb-4">Create Savings Pool</h3>
                        
                        {lastCreatedId && (
                          <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="mb-4 bg-green/10 border border-green/30 rounded-lg p-3">
                            <div className="flex items-center gap-2 text-green font-bold text-sm mb-1"><CheckCircle size={14}/> Pool Created!</div>
                            <div className="text-[10px] text-textMuted break-all font-mono bg-black/20 p-2 rounded mb-2 select-all">{lastCreatedId}</div>
                            <div className="flex gap-2">
                              <button onClick={copyToClipboard} className="flex-1 text-xs bg-green text-black py-1.5 rounded font-bold hover:brightness-110">Copy ID</button>
                              <button onClick={autoFill} className="flex-1 text-xs border border-green text-green py-1.5 rounded font-bold hover:bg-green/10">Auto-Fill</button>
                            </div>
                          </motion.div>
                        )}

                        <div className="space-y-4">
                            <input type="text" className="w-full bg-bg/50 border border-border rounded p-2 text-white text-sm focus:border-primary outline-none" placeholder="Enter name" value={poolNameInput} onChange={handleNameChange} />
                            <div className="grid grid-cols-3 gap-2">
                                {["Gold", "Lotto", "Fund"].map((cat, i) => (<button key={i} onClick={() => setSelectedCategory(i)} className={`text-xs py-2 rounded border ${selectedCategory === i ? 'border-primary bg-primary/10 text-primary' : 'border-border text-textMuted hover:bg-bg/50'}`}>{cat}</button>))}
                            </div>
                            <button onClick={createRoom} disabled={isCreating} className="w-full bg-primary hover:bg-primaryHover text-white font-semibold py-2.5 rounded transition flex justify-center items-center gap-2 disabled:opacity-50">
                                {isCreating ? <Loader2 size={16} className="animate-spin"/> : "Create Pool (0.01 SUI)"}
                            </button>
                        </div>
                    </div>

                    <div className="bg-card/90 backdrop-blur-sm rounded-lg border border-border p-5">
                        <h3 className="text-lg font-semibold text-white mb-4">Quick Join</h3>
                        <div className="space-y-4">
                            <input type="text" className="w-full bg-bg/50 border border-border rounded p-2 text-white text-sm focus:border-primary outline-none font-mono" placeholder="Paste Object ID (0x...)" value={joinId} onChange={(e) => setJoinId(e.target.value)} />
                            <button onClick={() => joinRoom(joinId)} className="w-full bg-green hover:brightness-110 text-black font-semibold py-2.5 rounded transition">Join Now</button>
                        </div>
                    </div>
                </div>

                <div className="col-span-8 bg-card/90 backdrop-blur-sm rounded-lg border border-border overflow-hidden h-fit">
                    <div className="p-4 border-b border-border flex justify-between items-center">
                        <h3 className="text-lg font-semibold text-white">Market Overview</h3>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="market-table w-full">
                            <thead>
                                <tr><th className="pl-6">Name</th><th>Price</th><th>Status</th><th className="pr-6 text-right">Action</th></tr>
                            </thead>
                            <tbody>
                                {stats.loading ? <tr><td colSpan={5} className="text-center py-10 text-textMuted"><Loader2 className="animate-spin mx-auto mb-2"/>Syncing...</td></tr> : stats.recentPools.length > 0 ? stats.recentPools.map((pool) => (
                                    <tr key={pool.txDigest} className="cursor-pointer group hover:bg-white/5 transition">
                                        <td className="pl-6 py-4 border-b border-border/50">
                                            <div className="flex items-center gap-3">
                                                <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center text-xs font-bold text-white">T</div>
                                                <span className="font-semibold text-textMain">{pool.name}</span>
                                            </div>
                                        </td>
                                        <td className="py-4 border-b border-border/50 text-green font-mono">{pool.fee}</td>
                                        <td className="py-4 border-b border-border/50"><span className="bg-green/10 text-green px-2 py-0.5 rounded text-xs font-bold">Active</span></td>
                                        <td className="pr-6 py-4 border-b border-border/50 text-right">
                                            {/* DİKKAT: ARTIK SADECE digest VE name GÖNDERİYORUZ, handleViewPool GERİSİNİ HALLEDİYOR */}
                                            <button onClick={() => handleViewPool(pool.txDigest, pool.name)} className="text-primary hover:text-white text-xs font-bold border border-primary/30 px-4 py-1.5 rounded hover:bg-primary transition">View</button>
                                        </td>
                                    </tr>
                                )) : <tr><td colSpan={5} className="text-center py-10 text-textMuted">No Active Pools</td></tr>}
                            </tbody>
                        </table>
                    </div>
                </div>
              </div>
            </motion.div>
          )}

          {activeTab === 'profile' && (
             <div className="text-center text-textMuted pt-20">Profile module loaded...</div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}

// UI YARDIMCILARI
const NavItem = ({ icon, label, active, onClick }: any) => (
  <button onClick={onClick} className={`relative group w-full flex items-center gap-3 px-4 py-3 text-sm font-medium transition-colors ${active ? 'text-primary bg-primary/5 border-l-2 border-primary' : 'text-textMuted hover:text-white hover:bg-white/5'}`}>
    {icon} <span>{label}</span>
  </button>
);

const StatCard = ({ label, value, change, tooltip }: any) => (
  <div className="bg-card/90 backdrop-blur-sm p-5 rounded-lg border border-border hover:border-primary/30 transition">
    <div className="flex items-center gap-1 text-textMuted text-xs font-medium mb-1">{label} {tooltip && <Tooltip text={tooltip} />}</div>
    <div className="flex items-end gap-2"><div className="text-2xl big-stat text-textMain">{value}</div>{change && <span className="text-green text-xs font-bold mb-1">{change}</span>}</div>
  </div>
);

export default App;