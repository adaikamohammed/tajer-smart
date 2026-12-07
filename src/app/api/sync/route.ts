import { NextResponse } from 'next/server';
import { getNeonSql, getDbConnectionString, getAvailableDbKeys, initTablesIfMissing } from '@/lib/db';
import { isAccountFrozen, DEFAULT_LOCK_INFO } from '@/lib/access-control';

export async function GET() {
  const dbUrl = getDbConnectionString();
  const availableKeys = getAvailableDbKeys();
  return NextResponse.json({
    configured: Boolean(dbUrl),
    foundEnvKeys: availableKeys,
    connectionStatus: dbUrl ? 'قاعدة البيانات مسجلة وجاهزة' : 'لم يتم العثور على متغيرات الاتصال في Vercel',
  });
}

export async function POST(req: Request) {
  const dbUrl = getDbConnectionString();
  if (!dbUrl) {
    const availableKeys = getAvailableDbKeys();
    return NextResponse.json({
      success: false,
      error: `لم يتم العثور على رابط Vercel Postgres. المفاتيح المتوفرة: [${availableKeys.join(', ') || 'لا توجد'}].`
    }, { status: 400 });
  }

  try {
    const query = getNeonSql()!;

    await initTablesIfMissing();

    const body = await req.json();
    const {
      user_id,
      since = null,
      contacts = [],
      products = [],
      transactions = [],
      deleted_contacts = [],
      deleted_products = [],
      deleted_transactions = []
    } = body;

    const userId = (user_id || 'admin213@gmail.com').trim().toLowerCase();
    const isFawzi = userId === 'admin213@gmail.com';

    // ─── حساب مقفول: رفض المزامنة (قفل الوصول) دون مسّ أي بيانات في القاعدة ───
    // لا حذف ولا تعديل — البيانات تبقى محفوظة بالكامل وتُستعاد فور رفع القفل.
    if (isAccountFrozen(userId)) {
      return NextResponse.json({
        success: false,
        locked: true,
        code: 'ACCOUNT_LOCKED',
        error: DEFAULT_LOCK_INFO.title,
      }, { status: 403 });
    }

    // ─── المزامنة التفاضلية: نُرجِع فقط ما تغيّر منذ آخر مزامنة ناجحة ───
    // نطرح دقيقتين كهامش أمان ضد فروق التوقيت ولئلا يُفوَّت أي صف كُتب أثناء المزامنة.
    // عند غياب since (أول مزامنة / جهاز جديد) يبقى null فيُحمَّل كل شيء كالسابق تماماً.
    const sinceParam: string | null = since
      ? new Date(new Date(since).getTime() - 2 * 60 * 1000).toISOString()
      : null;

    const delC  = (deleted_contacts  as string[]).filter(Boolean);
    const delP  = (deleted_products  as string[]).filter(Boolean);
    const delTx = (deleted_transactions as string[]).filter(Boolean);

    // ─── 1. تسجيل المحذوفات في Tombstone الدائم + حذفها من جداولها ───
    const tombstoneInserts: Promise<any>[] = [];
    const hardDeletes: Promise<any>[] = [];

    for (const id of delC) {
      tombstoneInserts.push(
        query`INSERT INTO deleted_items (id, entity_type, user_id) VALUES (${id}, 'contact', ${userId}) ON CONFLICT DO NOTHING;`
      );
      hardDeletes.push(
        isFawzi
          ? query`DELETE FROM contacts WHERE id = ${id} AND (user_id = 'admin213@gmail.com' OR user_id IS NULL);`
          : query`DELETE FROM contacts WHERE id = ${id} AND user_id = ${userId};`
      );
    }
    for (const id of delP) {
      tombstoneInserts.push(
        query`INSERT INTO deleted_items (id, entity_type, user_id) VALUES (${id}, 'product', ${userId}) ON CONFLICT DO NOTHING;`
      );
      hardDeletes.push(
        isFawzi
          ? query`DELETE FROM products WHERE id = ${id} AND (user_id = 'admin213@gmail.com' OR user_id IS NULL);`
          : query`DELETE FROM products WHERE id = ${id} AND user_id = ${userId};`
      );
    }
    for (const id of delTx) {
      tombstoneInserts.push(
        query`INSERT INTO deleted_items (id, entity_type, user_id) VALUES (${id}, 'transaction', ${userId}) ON CONFLICT DO NOTHING;`
      );
      hardDeletes.push(
        isFawzi
          ? query`DELETE FROM transactions WHERE id = ${id} AND (user_id = 'admin213@gmail.com' OR user_id IS NULL);`
          : query`DELETE FROM transactions WHERE id = ${id} AND user_id = ${userId};`
      );
    }

    if (tombstoneInserts.length > 0) await Promise.all(tombstoneInserts);
    if (hardDeletes.length > 0)     await Promise.all(hardDeletes);

    // ─── 2. جلب قوائم الـ Tombstone لفلترة أي بيانات قادمة ───
    const tombstones = isFawzi
      ? await query`SELECT id, entity_type FROM deleted_items WHERE user_id = 'admin213@gmail.com' OR user_id IS NULL;`
      : await query`SELECT id, entity_type FROM deleted_items WHERE user_id = ${userId};`;

    const deadContacts  = new Set(tombstones.filter((r: any) => r.entity_type === 'contact').map((r: any) => r.id));
    const deadProducts  = new Set(tombstones.filter((r: any) => r.entity_type === 'product').map((r: any) => r.id));
    const deadTx        = new Set(tombstones.filter((r: any) => r.entity_type === 'transaction').map((r: any) => r.id));

    // ─── 3. Upsert بالتوازي — مع تجاهل أي عنصر محذوف أو وهمي ───
    const isSeed = (id: string) => !id || String(id).includes('_seed_') || String(id).toLowerCase().includes('seed');
    const validContacts     = (contacts     as any[]).filter(c => c.id && c.name && !deadContacts.has(c.id) && !isSeed(c.id));
    const validProducts     = (products     as any[]).filter(p => p.id && p.name && !deadProducts.has(p.id) && !isSeed(p.id));
    const validTransactions = (transactions as any[]).filter(t => t.id           && !deadTx.has(t.id)        && !isSeed(t.id));

    if (validContacts.length > 0) {
      await Promise.all(validContacts.map((c: any) => query`
        INSERT INTO contacts (id, user_id, name, phone, photo_url, type, notes, category, location, credit_limit, balance)
        VALUES (${c.id}, ${userId}, ${c.name}, ${c.phone || null}, ${c.photo_url || null},
                ${c.type || 'customer'}, ${c.notes || null}, ${c.category || null},
                ${c.location || null}, ${c.credit_limit || 0}, ${c.balance || 0})
        ON CONFLICT (id) DO UPDATE SET
          user_id      = EXCLUDED.user_id,
          name         = EXCLUDED.name,
          phone        = EXCLUDED.phone,
          photo_url    = EXCLUDED.photo_url,
          type         = EXCLUDED.type,
          notes        = EXCLUDED.notes,
          category     = EXCLUDED.category,
          location     = EXCLUDED.location,
          credit_limit = EXCLUDED.credit_limit,
          balance      = EXCLUDED.balance,
          updated_at   = CASE WHEN
               contacts.name         IS DISTINCT FROM EXCLUDED.name
            OR contacts.phone        IS DISTINCT FROM EXCLUDED.phone
            OR contacts.photo_url    IS DISTINCT FROM EXCLUDED.photo_url
            OR contacts.type         IS DISTINCT FROM EXCLUDED.type
            OR contacts.notes        IS DISTINCT FROM EXCLUDED.notes
            OR contacts.category     IS DISTINCT FROM EXCLUDED.category
            OR contacts.location     IS DISTINCT FROM EXCLUDED.location
            OR contacts.credit_limit IS DISTINCT FROM EXCLUDED.credit_limit
            OR contacts.balance      IS DISTINCT FROM EXCLUDED.balance
            THEN NOW() ELSE contacts.updated_at END;
      `));
    }

    if (validProducts.length > 0) {
      await Promise.all(validProducts.map((p: any) => query`
        INSERT INTO products (id, user_id, name, barcode, photo_url, category, unit_type, pack_quantity,
                              cost_price, retail_price, retail_price_2, stock_quantity, min_stock_alert,
                              expiry_date, expiry_alert_days)
        VALUES (${p.id}, ${userId}, ${p.name}, ${p.barcode || null}, ${p.photo_url || null},
                ${p.category || null}, ${p.unit_type || 'piece'}, ${p.pack_quantity ? (Number(p.pack_quantity) || 1) : 1},
                ${p.cost_price || 0}, ${p.retail_price || 0}, ${p.retail_price_2 || 0}, ${p.stock_quantity || 0},
                ${p.min_stock_alert || 5}, ${p.expiry_date || null}, ${p.expiry_alert_days || 30})
        ON CONFLICT (id) DO UPDATE SET
          user_id           = EXCLUDED.user_id,
          name              = EXCLUDED.name,
          barcode           = EXCLUDED.barcode,
          photo_url         = EXCLUDED.photo_url,
          category          = EXCLUDED.category,
          unit_type         = EXCLUDED.unit_type,
          pack_quantity     = EXCLUDED.pack_quantity,
          cost_price        = EXCLUDED.cost_price,
          retail_price      = EXCLUDED.retail_price,
          retail_price_2    = EXCLUDED.retail_price_2,
          stock_quantity    = EXCLUDED.stock_quantity,
          min_stock_alert   = EXCLUDED.min_stock_alert,
          expiry_date       = EXCLUDED.expiry_date,
          expiry_alert_days = EXCLUDED.expiry_alert_days,
          updated_at        = CASE WHEN
               products.name            IS DISTINCT FROM EXCLUDED.name
            OR products.barcode         IS DISTINCT FROM EXCLUDED.barcode
            OR products.photo_url       IS DISTINCT FROM EXCLUDED.photo_url
            OR products.category        IS DISTINCT FROM EXCLUDED.category
            OR products.unit_type       IS DISTINCT FROM EXCLUDED.unit_type
            OR products.pack_quantity   IS DISTINCT FROM EXCLUDED.pack_quantity
            OR products.cost_price      IS DISTINCT FROM EXCLUDED.cost_price
            OR products.retail_price    IS DISTINCT FROM EXCLUDED.retail_price
            OR products.retail_price_2  IS DISTINCT FROM EXCLUDED.retail_price_2
            OR products.stock_quantity  IS DISTINCT FROM EXCLUDED.stock_quantity
            OR products.min_stock_alert IS DISTINCT FROM EXCLUDED.min_stock_alert
            OR products.expiry_date     IS DISTINCT FROM EXCLUDED.expiry_date
            THEN NOW() ELSE products.updated_at END;
      `));
    }

    if (validTransactions.length > 0) {
      await Promise.all(validTransactions.map(async (tx: any) => {
        const txCreatedAt = tx.created_at ? new Date(tx.created_at) : new Date();
        await query`
          INSERT INTO transactions (id, user_id, tx_type, contact_id, contact_name,
                                    total_amount, paid_amount, debt_amount,
                                    previous_balance, final_balance,
                                    subtotal_amount, total_discount, items_count,
                                    status, notes, created_at)
          VALUES (${tx.id}, ${userId}, ${tx.tx_type}, ${tx.contact_id || null}, ${tx.contact_name || null},
                  ${tx.total_amount || 0}, ${tx.paid_amount || 0}, ${tx.debt_amount || 0},
                  ${tx.previous_balance || 0}, ${tx.final_balance || 0},
                  ${tx.subtotal_amount || 0}, ${tx.total_discount || 0}, ${tx.items_count || (tx.items?.length || 0)},
                  ${tx.status || 'PAID'}, ${tx.notes || null}, ${txCreatedAt})
          ON CONFLICT (id) DO UPDATE SET
            user_id          = EXCLUDED.user_id,
            tx_type          = EXCLUDED.tx_type,
            contact_id       = EXCLUDED.contact_id,
            contact_name     = EXCLUDED.contact_name,
            total_amount     = EXCLUDED.total_amount,
            paid_amount      = EXCLUDED.paid_amount,
            debt_amount      = EXCLUDED.debt_amount,
            previous_balance = EXCLUDED.previous_balance,
            final_balance    = EXCLUDED.final_balance,
            subtotal_amount  = EXCLUDED.subtotal_amount,
            total_discount   = EXCLUDED.total_discount,
            items_count      = EXCLUDED.items_count,
            status           = EXCLUDED.status,
            notes            = EXCLUDED.notes,
            created_at       = COALESCE(transactions.created_at, EXCLUDED.created_at),
            updated_at       = CASE WHEN
                 transactions.tx_type          IS DISTINCT FROM EXCLUDED.tx_type
              OR transactions.contact_id       IS DISTINCT FROM EXCLUDED.contact_id
              OR transactions.contact_name     IS DISTINCT FROM EXCLUDED.contact_name
              OR transactions.total_amount     IS DISTINCT FROM EXCLUDED.total_amount
              OR transactions.paid_amount      IS DISTINCT FROM EXCLUDED.paid_amount
              OR transactions.debt_amount      IS DISTINCT FROM EXCLUDED.debt_amount
              OR transactions.previous_balance IS DISTINCT FROM EXCLUDED.previous_balance
              OR transactions.final_balance    IS DISTINCT FROM EXCLUDED.final_balance
              OR transactions.subtotal_amount  IS DISTINCT FROM EXCLUDED.subtotal_amount
              OR transactions.total_discount   IS DISTINCT FROM EXCLUDED.total_discount
              OR transactions.items_count      IS DISTINCT FROM EXCLUDED.items_count
              OR transactions.status           IS DISTINCT FROM EXCLUDED.status
              OR transactions.notes            IS DISTINCT FROM EXCLUDED.notes
              THEN NOW() ELSE transactions.updated_at END;
        `;
        if (tx.items?.length > 0) {
          // مسح أي سجلات قديمة للمعاملة في القاعدة قبل إعادة الإدخال النظيف لمنع التكرار
          await query`DELETE FROM transaction_items WHERE transaction_id = ${tx.id};`;
          await Promise.all((tx.items as any[]).map((item: any) => query`
            INSERT INTO transaction_items (transaction_id, product_id, product_name, quantity, packs_count, loose_count, pack_quantity, unit_type, unit_price, cost_price, original_price, discount_percent, discount_amount)
            VALUES (${tx.id}, ${item.product_id || null}, ${item.product_name || null},
                    ${item.quantity || 0}, ${item.packs_count || null}, ${item.loose_count || null},
                    ${item.pack_quantity ? (Number(item.pack_quantity) || 1) : 1}, ${item.unit_type || null},
                    ${item.unit_price || 0}, ${item.cost_price || 0},
                    ${item.original_price || item.unit_price || 0}, ${item.discount_percent || 0}, ${item.discount_amount || 0});
          `));
        }
      }));
    }

    // ─── 4. إرجاع البيانات — معزولة كلياً لكل تاجر، وتفاضلية عند توفّر since ───
    // الشرط (sinceParam IS NULL OR updated_at > sinceParam):
    //   • عند أول مزامنة (null) يُرجِع كل شيء كالسابق تماماً (متوافق رجعياً).
    //   • عند توفّر since يُرجِع فقط الصفوف التي تغيّرت فعلياً ⇐ تقليل نقل البيانات.
    const [cloudContacts, cloudProducts, cloudTx] = await Promise.all([
      isFawzi
        ? query`SELECT * FROM contacts WHERE (user_id = 'admin213@gmail.com' OR user_id IS NULL) AND (${sinceParam}::timestamptz IS NULL OR updated_at > ${sinceParam}::timestamptz) AND id NOT IN (SELECT id FROM deleted_items WHERE entity_type='contact') ORDER BY created_at DESC;`
        : query`SELECT * FROM contacts WHERE user_id = ${userId} AND (${sinceParam}::timestamptz IS NULL OR updated_at > ${sinceParam}::timestamptz) AND id NOT IN (SELECT id FROM deleted_items WHERE entity_type='contact' AND user_id = ${userId}) ORDER BY created_at DESC;`,

      isFawzi
        ? query`SELECT * FROM products WHERE (user_id = 'admin213@gmail.com' OR user_id IS NULL) AND (${sinceParam}::timestamptz IS NULL OR updated_at > ${sinceParam}::timestamptz) AND id NOT IN (SELECT id FROM deleted_items WHERE entity_type='product') ORDER BY created_at DESC;`
        : query`SELECT * FROM products WHERE user_id = ${userId} AND (${sinceParam}::timestamptz IS NULL OR updated_at > ${sinceParam}::timestamptz) AND id NOT IN (SELECT id FROM deleted_items WHERE entity_type='product' AND user_id = ${userId}) ORDER BY created_at DESC;`,

      isFawzi
        ? query`SELECT * FROM transactions WHERE (user_id = 'admin213@gmail.com' OR user_id IS NULL) AND (${sinceParam}::timestamptz IS NULL OR updated_at > ${sinceParam}::timestamptz) AND id NOT IN (SELECT id FROM deleted_items WHERE entity_type='transaction') ORDER BY created_at DESC;`
        : query`SELECT * FROM transactions WHERE user_id = ${userId} AND (${sinceParam}::timestamptz IS NULL OR updated_at > ${sinceParam}::timestamptz) AND id NOT IN (SELECT id FROM deleted_items WHERE entity_type='transaction' AND user_id = ${userId}) ORDER BY created_at DESC;`,
    ]);

    // عناصر العمليات: نحمّل فقط عناصر العمليات المُعادة (لا كل التاريخ) لتقليل النقل
    const returnedTxIds = (cloudTx as any[]).map((t: any) => t.id);
    const cloudItems = returnedTxIds.length > 0
      ? await query`SELECT * FROM transaction_items WHERE transaction_id = ANY(${returnedTxIds}::text[]);`
      : [];

    // ختم وقت السيرفر — يحفظه العميل ويرسله كـ since في المزامنة التالية (لا نعتمد على ساعة الجهاز)
    const nowRows = await query`SELECT NOW() AS server_time;`;
    const serverTime = (nowRows as any[])[0]?.server_time;

    const fullTransactions = (cloudTx as any[]).map((tx: any) => {
      const rawItems = (cloudItems as any[]).filter((it: any) => it.transaction_id === tx.id);
      const seen = new Set<string>();
      const cleanItems = rawItems.filter((it: any) => {
        const key = `${it.product_id || ''}_${it.product_name || ''}_${it.quantity}_${it.unit_price}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      return {
        ...tx,
        subtotal_amount: tx.subtotal_amount !== undefined ? Number(tx.subtotal_amount) : undefined,
        total_discount: tx.total_discount !== undefined ? Number(tx.total_discount) : undefined,
        items_count: tx.items_count !== undefined ? Number(tx.items_count) : undefined,
        items: cleanItems.map((item: any) => ({
          ...item,
          original_price: item.original_price !== undefined ? Number(item.original_price) : undefined,
          discount_percent: item.discount_percent !== undefined ? Number(item.discount_percent) : undefined,
          discount_amount: item.discount_amount !== undefined ? Number(item.discount_amount) : undefined,
        })),
      };
    });

    return NextResponse.json({
      success: true,
      server_time:  serverTime,
      delta:        Boolean(sinceParam),
      contacts:     cloudContacts,
      products:     cloudProducts,
      transactions: fullTransactions,
    });
  } catch (err: any) {
    console.error('Sync error:', err);
    return NextResponse.json({
      success: false,
      error: err?.message || 'خطأ في المزامنة'
    }, { status: 500 });
  }
}
