const express = require('express');
const axios = require('axios');
const app = express();
app.use(express.json());

// ============ CONFIG ============
const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN || 'EAAa9EnHd4FcBRkfdriYH8PT4AY1ZANASQaSBYlbRJlDal7BuCNkU72Y9zDDg9RZAh3hjQW5ZCiv5CitrLn4JuhKaZCBrcJZBWnlyBySX7NMMPrLtmVyuWKFUfuZCKabDEGLQVZB8QZCY1jsDB2mhKZCon8csCWPlUdDnK3Vuc8q2C9EBZC9RorucdKxM6KO3yZCMyzgKFBDoEbFfKqXsYEpFUo4c6VLh3ZBZBoEn7cx13ZBZBaspyanS010tIFAn3r7VoS3Pfi0aSnqbJ476eAvqIQ3DCZCR';
const PHONE_NUMBER_ID = process.env.PHONE_NUMBER_ID || '122147914770871';
const VERIFY_TOKEN = process.env.VERIFY_TOKEN || 'blaqbot_secret';
const BLAQ_API_KEY = process.env.BLAQ_API_KEY || 'METS_TA_CLE_BLAQMARQET_ICI';
const BLAQ_BASE = 'https://blaqmarqet.com/api';
// ================================

// Stockage temporaire des sessions
const sessions = {};

function getSession(phone) {
  if (!sessions[phone]) {
    sessions[phone] = { state: 'welcome', selectedProduct: null };
  }
  return sessions[phone];
}

// Envoyer un message texte
async function sendMessage(to, text) {
  try {
    await axios.post(
      `https://graph.facebook.com/v18.0/${PHONE_NUMBER_ID}/messages`,
      {
        messaging_product: 'whatsapp',
        to,
        type: 'text',
        text: { body: text }
      },
      { headers: { Authorization: `Bearer ${WHATSAPP_TOKEN}` } }
    );
  } catch (e) {
    console.error('Erreur envoi message:', e.response?.data || e.message);
  }
}

// Charger les produits depuis blaqmarqet
async function getProducts() {
  try {
    const res = await axios.get(`${BLAQ_BASE}/products.php?api_key=${BLAQ_API_KEY}`);
    const data = res.data;
    return Array.isArray(data) ? data : (data.data || data.products || []);
  } catch (e) {
    return [];
  }
}

// Passer une commande sur blaqmarqet
async function buyProduct(productId) {
  try {
    const params = new URLSearchParams();
    params.append('action', 'buyProduct');
    params.append('id', productId);
    params.append('amount', '1');
    params.append('api_key', BLAQ_API_KEY);

    const res = await axios.post(`${BLAQ_BASE}/buy_product`, params);
    return res.data;
  } catch (e) {
    return { status: 'error', msg: 'Erreur réseau' };
  }
}

// Vérifier une commande
async function checkOrder(orderId) {
  try {
    const res = await axios.get(`${BLAQ_BASE}/order.php?api_key=${BLAQ_API_KEY}&id=${orderId}`);
    return res.data;
  } catch (e) {
    return null;
  }
}

// Logique principale du bot
async function handleMessage(from, text) {
  const session = getSession(from);
  const msg = text.trim().toLowerCase();

  // MENU PRINCIPAL
  if (msg === 'menu' || msg === 'start' || msg === 'bonjour' || msg === 'salut' || msg === 'hi' || msg === 'hello' || session.state === 'welcome') {
    session.state = 'menu';
    await sendMessage(from,
      `👋 Bienvenue sur *BlaqBot Shop* 🛒\n\nChoisissez une option :\n\n1️⃣ Voir les produits\n2️⃣ Suivre une commande\n3️⃣ Aide\n\n_Tapez le numéro de votre choix_`
    );
    return;
  }

  // MENU
  if (session.state === 'menu' || msg === '1' || msg === '2' || msg === '3') {
    if (msg === '1' || msg.includes('produit') || msg.includes('catalogue') || msg.includes('voir')) {
      session.state = 'products';
      await sendMessage(from, '⏳ Chargement des produits...');
      const products = await getProducts();

      if (!products.length) {
        await sendMessage(from, '😔 Aucun produit disponible pour le moment.\n\nTapez *menu* pour revenir.');
        session.state = 'menu';
        return;
      }

      session.products = products.slice(0, 10);
      let msg = `🛍️ *Nos produits disponibles :*\n\n`;
      session.products.forEach((p, i) => {
        const name = p.name || p.title || 'Produit';
        const price = p.price || p.sell_price || '?';
        msg += `${i + 1}️⃣ *${name}*\n   💰 ₦${Number(price).toLocaleString()}\n\n`;
      });
      msg += `_Tapez le numéro du produit pour commander_\n_Tapez *menu* pour revenir_`;
      await sendMessage(from, msg);
      session.state = 'select_product';

    } else if (msg === '2' || msg.includes('commande') || msg.includes('suivre')) {
      session.state = 'order_check';
      await sendMessage(from, '📦 Entrez votre *ID de commande* (ex: JF465f728...) :');

    } else if (msg === '3' || msg.includes('aide') || msg.includes('help')) {
      await sendMessage(from,
        `🆘 *Comment ça marche ?*\n\n1️⃣ Tapez *1* pour voir les produits\n2️⃣ Choisissez un produit par son numéro\n3️⃣ Confirmez votre commande\n4️⃣ Recevez vos accès instantanément ✅\n\nTapez *menu* à tout moment pour revenir au menu.`
      );
      session.state = 'menu';

    } else {
      await sendMessage(from, `Je n'ai pas compris 😅\n\nTapez *menu* pour voir les options disponibles.`);
    }
    return;
  }

  // SÉLECTION PRODUIT
  if (session.state === 'select_product') {
    if (msg === 'menu') { session.state = 'welcome'; await handleMessage(from, 'menu'); return; }
    const index = parseInt(msg) - 1;
    if (isNaN(index) || !session.products || index < 0 || index >= session.products.length) {
      await sendMessage(from, `❌ Numéro invalide. Tapez un numéro entre 1 et ${session.products?.length || '?'}.\n\nOu tapez *menu* pour revenir.`);
      return;
    }
    const product = session.products[index];
    session.selectedProduct = product;
    session.state = 'confirm_order';
    const name = product.name || product.title || 'Produit';
    const price = product.price || product.sell_price || '?';
    await sendMessage(from,
      `🛒 *Confirmation de commande*\n\n📦 Produit : *${name}*\n💰 Prix : ₦${Number(price).toLocaleString()}\n\nTapez *OUI* pour confirmer\nTapez *NON* pour annuler`
    );
    return;
  }

  // CONFIRMATION COMMANDE
  if (session.state === 'confirm_order') {
    if (msg === 'oui' || msg === 'yes' || msg === 'confirmer' || msg === 'ok') {
      await sendMessage(from, '⏳ Traitement de votre commande...');
      const result = await buyProduct(session.selectedProduct.id || session.selectedProduct.product_id);

      if (result.status === 'success') {
        const items = result.data || [];
        let response = `✅ *Commande réussie !*\n\n🔑 *Vos accès :*\n`;
        items.forEach((item, i) => { response += `\n${i + 1}. ${item}`; });
        response += `\n\n📋 Trans ID : ${result.trans_id || 'N/A'}\n\n🙏 Merci pour votre achat !\n\nTapez *menu* pour continuer.`;
        await sendMessage(from, response);
      } else {
        await sendMessage(from, `❌ Commande échouée : ${result.msg || 'Erreur inconnue'}\n\nVérifiez votre solde sur blaqmarqet.com\n\nTapez *menu* pour réessayer.`);
      }
      session.selectedProduct = null;
      session.state = 'menu';

    } else if (msg === 'non' || msg === 'no' || msg === 'annuler') {
      session.selectedProduct = null;
      session.state = 'menu';
      await sendMessage(from, `❌ Commande annulée.\n\nTapez *menu* pour revenir au menu.`);
    } else {
      await sendMessage(from, `Tapez *OUI* pour confirmer ou *NON* pour annuler.`);
    }
    return;
  }

  // VÉRIFICATION COMMANDE
  if (session.state === 'order_check') {
    if (msg === 'menu') { session.state = 'welcome'; await handleMessage(from, 'menu'); return; }
    const order = await checkOrder(text.trim());
    if (order && order.status !== 'error') {
      await sendMessage(from, `📦 *Détails commande*\n\nID: ${text.trim()}\nStatut: ${order.status || 'Traitée'} ✅\n\nTapez *menu* pour revenir.`);
    } else {
      await sendMessage(from, `❌ Commande introuvable.\n\nVérifiez l'ID et réessayez.\n\nTapez *menu* pour revenir.`);
    }
    session.state = 'menu';
    return;
  }

  // Fallback
  await sendMessage(from, `Tapez *menu* pour voir les options disponibles 👇`);
}

// ===== WEBHOOK VERIFY =====
app.get('/webhook', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  if (mode === 'subscribe' && token === VERIFY_TOKEN) {
    console.log('Webhook vérifié !');
    res.status(200).send(challenge);
  } else {
    res.sendStatus(403);
  }
});

// ===== WEBHOOK RECEIVE =====
app.post('/webhook', async (req, res) => {
  res.sendStatus(200);
  try {
    const body = req.body;
    if (body.object !== 'whatsapp_business_account') return;
    const entry = body.entry?.[0];
    const changes = entry?.changes?.[0];
    const value = changes?.value;
    const messages = value?.messages;
    if (!messages?.length) return;
    const message = messages[0];
    const from = message.from;
    const text = message.text?.body;
    if (!text) return;
    console.log(`Message de ${from}: ${text}`);
    await handleMessage(from, text);
  } catch (e) {
    console.error('Erreur webhook:', e.message);
  }
});

app.get('/', (req, res) => res.send('BlaqBot is running! 🚀'));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`BlaqBot démarré sur le port ${PORT}`));
