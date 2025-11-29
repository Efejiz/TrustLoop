module fun_coin::coingunu {
    use sui::object::{Self, UID};
    use sui::transfer;
    use sui::tx_context::{Self, TxContext};
    use sui::coin::{Self, Coin};
    use sui::balance::{Self, Balance};
    use sui::sui::SUI;
    use std::vector;
    use sui::random::{Self, Random}; // GÜVENLİK İÇİN EKLENDİ

    // --- HATA KODLARI ---
    const E_ODA_DOLU: u64 = 0;
    const E_YANLIS_MIKTAR: u64 = 1;
    const E_ZATEN_ODEDI: u64 = 3;
    const E_UYE_DEGIL: u64 = 4;
    const E_KIMSE_YOK: u64 = 6;
    const E_HAVUZ_KAPALI: u64 = 7;

    struct AdminCap has key, store { id: UID }

    struct Participant has store, copy, drop {
        addr: address,
        score: u64
    }

    struct Room has key, store {
        id: UID,
        isim: vector<u8>,
        aciklama: vector<u8>,
        kategori: u8,
        giris_ucreti: u64,
        kapasite: u64,
        katilimcilar: vector<Participant>, 
        odeme_yapanlar: vector<address>,
        kasa: Balance<SUI>,
        doldu_mu: bool,
        mevcut_tur: u64,
        kazananlar: vector<address>,
        aktif_mi: bool
    }

    fun init(ctx: &mut TxContext) {
        let admin_cap = AdminCap { id: object::new(ctx) };
        transfer::public_transfer(admin_cap, tx_context::sender(ctx));
    }

    // --- 1. ODA OLUŞTUR ---
    public entry fun create_room(
        _: &AdminCap, 
        isim: vector<u8>,
        aciklama: vector<u8>,
        ucret: u64, 
        kapasite: u64,
        kategori: u8,
        ctx: &mut TxContext
    ) {
        let room = Room {
            id: object::new(ctx),
            isim: isim,
            aciklama: aciklama,
            kategori: kategori,
            giris_ucreti: ucret,
            kapasite: kapasite,
            katilimcilar: vector::empty(),
            odeme_yapanlar: vector::empty(),
            kasa: balance::zero(),
            doldu_mu: false,
            mevcut_tur: 1,
            kazananlar: vector::empty(),
            aktif_mi: true
        };
        transfer::share_object(room);
    }

    // --- 2. ODAYA KATIL (GÜVENLİ RASTGELE PUAN) ---
    entry fun join_room(room: &mut Room, odeme: Coin<SUI>, r: &Random, ctx: &mut TxContext) {
        assert!(room.aktif_mi, E_HAVUZ_KAPALI);
        assert!(vector::length(&room.katilimcilar) < room.kapasite, E_ODA_DOLU);
        assert!(coin::value(&odeme) == room.giris_ucreti, E_YANLIS_MIKTAR);

        let bakiye = coin::into_balance(odeme);
        balance::join(&mut room.kasa, bakiye);

        // GÜVENLİ PUAN OLUŞTURMA (Sunucu taraflı)
        let mut generator = random::new_generator(r, ctx);
        let score = random::generate_u64_in_range(&mut generator, 50, 100); // 50 ile 100 arası

        let sender = tx_context::sender(ctx);
        
        let new_participant = Participant {
            addr: sender,
            score: score
        };
        vector::push_back(&mut room.katilimcilar, new_participant);
        vector::push_back(&mut room.odeme_yapanlar, sender);

        if (vector::length(&room.katilimcilar) == room.kapasite) {
            room.doldu_mu = true;
        }
    }

    // --- 3. ÖDEME YAP ---
    public entry fun make_payment(room: &mut Room, odeme: Coin<SUI>, ctx: &mut TxContext) {
        assert!(room.aktif_mi, E_HAVUZ_KAPALI);
        let sender = tx_context::sender(ctx);
        
        let mut_is_member = false;
        let len = vector::length(&room.katilimcilar);
        let mut_i = 0;
        while (mut_i < len) {
            let p = vector::borrow(&room.katilimcilar, mut_i);
            if (p.addr == sender) {
                mut_is_member = true;
                break
            };
            mut_i = mut_i + 1;
        };

        assert!(mut_is_member, E_UYE_DEGIL);
        assert!(!vector::contains(&room.odeme_yapanlar, &sender), E_ZATEN_ODEDI);
        assert!(coin::value(&odeme) == room.giris_ucreti, E_YANLIS_MIKTAR);

        let bakiye = coin::into_balance(odeme);
        balance::join(&mut room.kasa, bakiye);
        vector::push_back(&mut room.odeme_yapanlar, sender);
    }

    // --- 4. PARA DAĞIT ---
    public entry fun trigger_distribution(room: &mut Room, ctx: &mut TxContext) {
        assert!(room.aktif_mi, E_HAVUZ_KAPALI);
        let kasa_miktari = balance::value(&room.kasa);
        assert!(kasa_miktari > 0, E_YANLIS_MIKTAR);

        let len = vector::length(&room.katilimcilar);
        let mut_i = 0;
        
        let mut_highest_score = 0;
        let mut_winner_addr = @0x0; 
        let mut_found_winner = false;

        while (mut_i < len) {
            let p = vector::borrow(&room.katilimcilar, mut_i);
            
            if (!vector::contains(&room.kazananlar, &p.addr)) {
                if (!mut_found_winner || p.score > mut_highest_score) {
                    mut_highest_score = p.score;
                    mut_winner_addr = p.addr;
                    mut_found_winner = true;
                };
            };
            mut_i = mut_i + 1;
        };

        assert!(mut_found_winner, E_KIMSE_YOK);

        let odeme = coin::take(&mut room.kasa, kasa_miktari, ctx);
        transfer::public_transfer(odeme, mut_winner_addr);

        vector::push_back(&mut room.kazananlar, mut_winner_addr);
        room.mevcut_tur = room.mevcut_tur + 1;
        
        while (!vector::is_empty(&room.odeme_yapanlar)) {
            vector::pop_back(&mut room.odeme_yapanlar);
        };
    }

    // --- 5. HAVUZ SİL (GÜVENLİ - PARA İADELİ) ---
    public entry fun delete_room(
        _: &AdminCap,
        room: &mut Room,
        ctx: &mut TxContext
    ) {
        room.aktif_mi = false;

        // Kasada kalan parayı admine geri gönder
        let amount = balance::value(&room.kasa);
        if (amount > 0) {
            let coin = coin::take(&mut room.kasa, amount, ctx);
            transfer::public_transfer(coin, tx_context::sender(ctx));
        };
    }
}