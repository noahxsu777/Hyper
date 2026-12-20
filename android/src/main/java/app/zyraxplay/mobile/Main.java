package app.zyraxplay.mobile;

import android.app.*;
import android.os.*;
import android.view.*;
import android.widget.*;
import android.content.*;
import android.net.Uri;
import android.webkit.*;
import java.io.*;
import java.util.*;

import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.text.*;
import android.view.inputmethod.*;
import org.json.*;
public class Main extends Activity {
 static final String IPAD="Mozilla/5.0 (iPad; CPU OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1";
 static final Map<String,String> sites=new LinkedHashMap<>();
 static {
  sites.put("netflix","https://www.netflix.com/browse");
  sites.put("youtube","https://www.youtube.com/");
  sites.put("twitch","https://www.twitch.tv/");
  sites.put("peelink","https://www.peelink2.com/inicio");
  sites.put("freedrama","https://freedrama.ai/");
  sites.put("pelisjuanita","https://pelisjuanita.com/inicio.php?redirect=%2Fmovies%2F");
  sites.put("prime","https://www.primevideo.com/");
  sites.put("disney","https://www.disneyplus.com/");
  sites.put("vimeo","https://vimeo.com/");
  sites.put("plex","https://watch.plex.tv/");
  sites.put("archive","https://archive.org/details/feature_films");
 }
 static final int BG=0xff0a0a10,CARD=0xff191922,LIGHT=0xff282735,WHITE=0xfff7f6ff,MUTED=0xffaaa9bf,PURPLE=0xff7751ed,LILAC=0xffbaabff,GREEN=0xff61dfbe;
 static final String[] labels={"Netflix","YouTube","Twitch","Peelink","FreeDrama","Pelis Juanita","Prime Video","Disney+","Vimeo","Plex","Archive"};
 final Handler ui=new Handler(Looper.getMainLooper());
 SharedPreferences prefs;
 FrameLayout root,stage;
 LinearLayout room,feed,listed;
 ScrollView scroll;
 EditText name,code,message;
 TextView status,people,control,play,caption,create;
 RoomWire wire;
 String nick,client,roomCode="",role="",myId="",app="",sharedKey="",target="";
 JSONArray roster=new JSONArray();
 JSONObject activity;
 long received;
 int epoch,retries;
 boolean locked,solo,muted,resumed;
 WebView web;
 View full;
 WebChromeClient.CustomViewCallback callback;
 volatile boolean block;
 int dp(int x){return Math.round(getResources().getDisplayMetrics().density*x);}
 LinearLayout box(boolean row){
  LinearLayout l=new LinearLayout(this);l.setOrientation(row?0:1);l.setGravity(row?Gravity.CENTER_VERTICAL:Gravity.START);return l;
 }
 void pad(View v,int x,int y){v.setPadding(dp(x),dp(y),dp(x),dp(y));}
 void surface(View v,int color,int radius){
  GradientDrawable d=new GradientDrawable();d.setColor(color);d.setCornerRadius(dp(radius));v.setBackground(d);
 }
 TextView text(String s,int size,int color,boolean bold){
  TextView t=new TextView(this);t.setText(s);t.setTextColor(color);t.setTextSize(size);t.setGravity(Gravity.CENTER_VERTICAL);
  if(bold)t.setTypeface(Typeface.DEFAULT_BOLD);return t;
 }
 TextView action(String s,int color,Runnable task){
  TextView b=text(s,14,WHITE,true);b.setGravity(Gravity.CENTER);b.setMinHeight(dp(44));pad(b,12,7);surface(b,color,16);
  b.setFocusable(true);b.setOnClickListener(v->{v.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY);task.run();});return b;
 }
 void fill(LinearLayout l,View v,int h){l.addView(v,-1,h<0?h:dp(h));}
 void weight(LinearLayout l,View v){boolean row=l.getOrientation()==0;l.addView(v,new LinearLayout.LayoutParams(row?0:-1,row?-2:0,1));}
 void gap(LinearLayout l,int n){l.addView(new Space(this),dp(n),dp(n));}
 EditText field(String hint,String value,int max){
  EditText e=new EditText(this);e.setHint(hint);e.setText(value);e.setTextSize(16);e.setTextColor(WHITE);e.setHintTextColor(MUTED);e.setSingleLine(true);
  e.setFilters(new InputFilter[]{new InputFilter.LengthFilter(max)});surface(e,CARD,17);pad(e,15,12);e.setMinHeight(dp(48));return e;
 }
 ImageView logo(String key,int size){
  ImageView i=new ImageView(this);i.setImageResource(getResources().getIdentifier(key,"drawable",getPackageName()));
  i.setScaleType(ImageView.ScaleType.FIT_CENTER);i.setLayoutParams(new LinearLayout.LayoutParams(dp(size),dp(size)));return i;
 }
 String label(String key){int i=new ArrayList<>(sites.keySet()).indexOf(key);return i<0?"ZyraxPlay":labels[i];}
 void toast(String s){Toast.makeText(this,s,Toast.LENGTH_SHORT).show();}
 void hideKeys(){((InputMethodManager)getSystemService(INPUT_METHOD_SERVICE)).hideSoftInputFromWindow(root.getWindowToken(),0);}
 @Override public void onCreate(Bundle b){
  super.onCreate(b);prefs=getSharedPreferences("native",0);
  client=prefs.getString("client",UUID.randomUUID().toString());prefs.edit().putString("client",client).apply();
  block=prefs.getBoolean("filter",true);nick=prefs.getString("nick","");
  root=new FrameLayout(this);root.setBackgroundColor(BG);
  if(Build.VERSION.SDK_INT>=35)root.setOnApplyWindowInsetsListener((v,w)->{
   Insets i=w.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());
   v.setPadding(i.left,i.top,i.right,i.bottom);return WindowInsets.CONSUMED;
  });
  setContentView(root);
  if(b!=null && !b.getString("room","").isEmpty())enter(b.getString("room"));else home();
 }
 void home(){
  epoch++;ui.removeCallbacksAndMessages(null);
  if(wire!=null)wire.close(true);
  wire=null;destroyPlayer();roomCode="";role="";myId="";sharedKey="";activity=null;solo=false;locked=false;roster=new JSONArray();
  root.removeAllViews();ScrollView s=new ScrollView(this);root.addView(s);
  LinearLayout l=box(false);s.addView(l);pad(l,20,26);
  LinearLayout brand=box(true);brand.addView(logo("icon",45));gap(brand,10);weight(brand,text("ZyraxPlay",24,WHITE,true));
  brand.addView(action("Ajustes",CARD,this::settings));fill(l,brand,-2);gap(l,28);
  LinearLayout card=box(false);pad(card,18,20);
  GradientDrawable g=new GradientDrawable(GradientDrawable.Orientation.TL_BR,new int[]{0xff37265e,0xff1b192c,0xff14141e});g.setCornerRadius(dp(26));card.setBackground(g);
  fill(card,text("¿Qué vemos hoy?",26,WHITE,true),-2);gap(card,6);fill(card,text("Crea una sala o entra con una invitación.",14,0xffd4cce8,false),-2);gap(card,18);
  name=field("Tu nombre",nick,24);fill(card,name,-2);gap(card,10);
  create=action("＋  Crear sala",PURPLE,()->join(true));fill(card,create,52);
  gap(card,12);LinearLayout line=box(true);code=field("Código o enlace","",200);weight(line,code);gap(line,8);
  line.addView(action("Entrar",LIGHT,()->join(false)));fill(card,line,-2);fill(l,card,-2);
  code.setOnEditorActionListener((v,i,e)->{join(false);return true;});
  String recent=prefs.getString("last","");
  if(recent.matches("[A-Z0-9]{6}")){gap(l,12);fill(l,action("Continuar en "+recent+"   ›",CARD,()->{code.setText(recent);join(false);}),-2);}
  gap(l,24);LinearLayout bar=box(true);weight(bar,text("Salas abiertas",19,WHITE,true));bar.addView(action("Actualizar",CARD,this::refresh));fill(l,bar,-2);
  listed=box(false);fill(l,listed,-2);refresh();
 }
 void refresh(){
  int stamp=epoch;listed.removeAllViews();listed.addView(text("Buscando salas…",14,MUTED,false));
  RoomWire.rooms(RoomWire.HOST,false,j->ui.post(()->{
   if(stamp!=epoch)return;
   listed.removeAllViews();JSONArray list=j.optJSONArray("rooms");
   if(list==null||list.length()==0){gap(listed,14);listed.addView(text(j.optString("error","Todavía no hay salas abiertas."),14,MUTED,false));return;}
   for(int i=0;i<list.length();i++){
    JSONObject r=list.optJSONObject(i);String k=r.optString("code");
    gap(listed,10);fill(listed,action(r.optString("host","Sala")+"   ·   "+k+"   ·   "+r.optInt("viewers")+" en línea",CARD,()->{code.setText(k);join(false);}),-2);
   }
  }));
 }
 void join(boolean make){
  nick=name.getText().toString().trim();
  if(nick.isEmpty()){name.setError("Escribe tu nombre");return;}
  prefs.edit().putString("nick",nick).apply();hideKeys();
  if(!make){
   String key=code.getText().toString().trim();
   if(key.startsWith("https://"))key=Uri.parse(key).getLastPathSegment();
   if(key==null||!key.matches("[a-zA-Z0-9]{6}")){code.setError("Usa un código de 6 caracteres");return;}
   enter(key.toUpperCase(Locale.ROOT));return;
  }
  int stamp=epoch;create.setEnabled(false);create.setText("Creando…");
  RoomWire.rooms(RoomWire.HOST,true,j->ui.post(()->{
   if(stamp!=epoch)return;
   create.setEnabled(true);create.setText("＋  Crear sala");
   if(j.optString("code").matches("[A-Z0-9]{6}"))enter(j.optString("code"));else toast(j.optString("error","No se pudo crear"));
  }));
 }
 void enter(String key){
  waitingSince=SystemClock.elapsedRealtime();nextCheck=0;pending="";pendingOpen=false;welcomeSeen=false;
  roomCode=key;int stamp=++epoch;retries=0;
  root.removeAllViews();room=box(false);root.addView(room);
  LinearLayout top=box(true);pad(top,10,6);top.addView(action("‹",CARD,this::confirmExit));gap(top,10);
  LinearLayout info=box(false);info.addView(text("Sala "+key,17,WHITE,true));status=text("Conectando…",12,MUTED,false);info.addView(status);weight(top,info);
  top.addView(action("Invitar",0xff33255b,()->{
   Intent share=new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT,"Ven a ZyraxPlay · "+key+"\nhttps://hyper-umber-sigma.vercel.app/"+key);
   startActivity(Intent.createChooser(share,"Invitar a la sala"));
  }));fill(room,top,-2);
  stage=new FrameLayout(this);stage.setBackgroundColor(0xff10101b);fill(room,stage,230);emptyStage();
  LinearLayout tools=box(true);pad(tools,8,4);
  control=action("Apps",PURPLE,this::catalog);tools.addView(control);gap(tools,4);
  play=action("▶ Ⅱ",CARD,this::toggle);tools.addView(play);gap(tools,4);
  caption=action("Ver juntos",CARD,this::publish);weight(tools,caption);gap(tools,4);
  tools.addView(action("⛶",CARD,this::expand));gap(tools,4);tools.addView(action("•••",CARD,this::options));fill(room,tools,-2);
  LinearLayout tabs=box(true);pad(tabs,12,4);weight(tabs,text("Chat",18,WHITE,true));people=action("Gente",CARD,this::participants);tabs.addView(people);fill(room,tabs,-2);
  scroll=new ScrollView(this);feed=box(false);pad(feed,14,6);scroll.addView(feed);weight(room,scroll);
  LinearLayout input=box(true);pad(input,8,7);message=field("Escribe un mensaje","",400);message.setImeOptions(EditorInfo.IME_ACTION_SEND);
  message.setOnEditorActionListener((v,i,e)->{sendChat();return true;});
  weight(input,message);gap(input,6);input.addView(action("↑",PURPLE,this::sendChat));fill(room,input,-2);
  room.addOnLayoutChangeListener((v,a,b,c,d,e,f,g,h)->{if(d-b!=h-f)resize();});
  wire=new RoomWire(RoomWire.HOST,key,nick,client,j->ui.post(()->{if(epoch==stamp)event(j);}));
  wire.connect();ui.postDelayed(ticker,900);ui.postDelayed(checkRoom,1000);
 }
 void sendChat(){
  String s=message.getText().toString().trim();
  if(!s.isEmpty() && send("type","chat","text",s))message.setText("");
 }
 boolean send(Object... fields){if(wire!=null&&wire.send(fields))return true;toast("Reconectando a la sala…");return false;}
 void confirmExit(){new AlertDialog.Builder(this).setTitle("¿Salir de la sala?").setMessage("Podrás volver con el código "+roomCode+".").setPositiveButton("Salir",(d,i)->home()).setNegativeButton("Cancelar",null).show();}
 boolean host(){return role.equals("owner")||role.equals("moderator");}
 long waitingSince,nextCheck;
 boolean welcomeSeen,pendingOpen;
 Dialog appsDialog;
 void refreshRoom(){
  if(wire==null||!wire.joined||waitingSince!=0)return;
  if(wire.send("type","sync"))waitingSince=SystemClock.elapsedRealtime();
 }
 final Runnable checkRoom=new Runnable(){public void run(){
  if(wire==null)return;
  ui.postDelayed(this,1000);
  if(!resumed)return;
  long now=SystemClock.elapsedRealtime();
  if(waitingSince!=0&&now-waitingSince>10000){
   status.setText("Reconectando…");status.setTextColor(LILAC);
   waitingSince=now;welcomeSeen=false;wire.connect();
  }else if(now>=nextCheck)refreshRoom();
 }};
 void event(JSONObject j){
  String type=j.optString("type");
  if(type.equals("welcome")||type.equals("presence")){
   if(type.equals("welcome")){
    waitingSince=0;nextCheck=SystemClock.elapsedRealtime()+15000;
    retries=0;role=j.optString("role");myId=j.optJSONObject("you").optString("id");prefs.edit().putString("last",roomCode).apply();
    if(!welcomeSeen){
     JSONArray history=j.optJSONArray("history");feed.removeAllViews();if(history!=null)for(int i=0;i<history.length();i++)chat(history.optJSONObject(i),false);
     bottom();welcomeSeen=true;
    }
    JSONObject a=j.optJSONObject("activity");
    if(pendingOpen&&host()&&app.equals("netflix")&&(a==null||!"netflix".equals(a.optString("kind")))){
     pendingOpen=!wire.openNetflix();
    }else{pendingOpen=false;sync(a);}
   }
   roster=j.optJSONArray("viewers");locked=j.optBoolean("locked");
   people.setText("Gente  ·  "+roster.length());status.setText("● En línea  ·  "+(host()?"Anfitrión":"Invitado"));status.setTextColor(GREEN);
  }else if(type.equals("chat"))chat(j.optJSONObject("message"),true);
  else if(type.equals("role"))role=j.optString("role");
  else if(type.equals("activity"))sync(j.optJSONObject("activity"));
  else if(type.equals("app-denied")){pending="";pendingOpen=false;caption.setText("Ver juntos");toast(j.optString("reason"));}
  else if(type.equals("disconnected")){
   waitingSince=0;welcomeSeen=false;
   status.setText("Reconectando…");status.setTextColor(LILAC);
   ui.postDelayed(()->{if(wire!=null&&wire.ws==null){waitingSince=SystemClock.elapsedRealtime();wire.connect();}},Math.min(6000,500<<Math.min(4,retries++)));
  }else if(Arrays.asList("no-room","denied","kicked","replaced").contains(type)){toast(j.optString("reason","La conexión a la sala terminó."));home();}
 }
 void bottom(){scroll.post(()->scroll.fullScroll(View.FOCUS_DOWN));}
 void chat(JSONObject m,boolean live){
  if(m==null)return;
  String body=m.optString("text",m.optString("char","GIF")),who=m.optString("name");
  boolean mine=myId.equals(m.optString("viewerId","?"));
  long remain=m.optLong("at",System.currentTimeMillis())+43200000L-System.currentTimeMillis();
  if(remain<=0)return;
  LinearLayout item=box(false);pad(item,0,5);
  if(!who.isEmpty())item.addView(text(mine?"Tú":who,12,mine?GREEN:LILAC,true));
  TextView line=text(body,who.isEmpty()?13:16,who.isEmpty()?MUTED:WHITE,false);
  if(!who.isEmpty()){pad(line,12,8);surface(line,mine?0xff382961:CARD,15);}
  item.addView(line);
  if(body.startsWith("https://")){
   Uri u=Uri.parse(body);for(String k:sites.keySet())if(valid(u,k)){
    item.addView(action("Abrir "+label(k),LIGHT,()->launch(k,body,true)));break;
   }
  }
  feed.addView(item);if(feed.getChildCount()>250)feed.removeViewAt(0);
  ui.postDelayed(()->feed.removeView(item),remain);if(live&&(mine||!scroll.canScrollVertically(1)||scroll.getChildAt(0).getHeight()-scroll.getScrollY()-scroll.getHeight()<150))bottom();
 }
 Dialog sheet(String title,LinearLayout content){
  Dialog d=new Dialog(this);d.requestWindowFeature(Window.FEATURE_NO_TITLE);
  LinearLayout shell=box(false);surface(shell,CARD,24);pad(shell,18,16);
  TextView head=text(title,21,WHITE,true);fill(shell,head,42);gap(shell,8);
  ScrollView pane=new ScrollView(this);pane.addView(content);shell.addView(pane,new LinearLayout.LayoutParams(-1,-2,1));
  gap(shell,10);fill(shell,action("Cerrar",LIGHT,d::dismiss),46);
  d.setContentView(shell);Window w=d.getWindow();w.setBackgroundDrawableResource(android.R.color.transparent);w.setGravity(Gravity.BOTTOM);
  d.show();w.setLayout(Math.min(root.getWidth(),dp(550)),Math.max(dp(270),(int)(root.getHeight()*.79)));return d;
 }
 void choose(String k){
  if(!k.equals("netflix")){launch(k,sites.get(k),true);return;}
  if(activity!=null&&"netflix".equals(activity.optString("kind"))){
   solo=false;sharedKey="";sync(activity);refreshRoom();return;
  }
  if(!host()){launch(k,sites.get(k),true);return;}
  // Queue only the platform selection if the room is reconnecting.
  pendingOpen=!wire.openNetflix();
  launch(k,sites.get(k),true);
  caption.setText(pendingOpen?"Conectando…":"Abriendo…");
 }
 void catalog(){
  LinearLayout l=box(false);Dialog d=sheet("Apps de la sala",l);appsDialog=d;d.setOnDismissListener(x->{if(appsDialog==d)appsDialog=null;});
  fill(l,text("El anfitrión abre Netflix para la sala. Cada persona inicia sesión por separado. En YouTube, toca Ver juntos al elegir el vídeo.",14,MUTED,false),-2);
  LinearLayout row=null;int n=0;
  for(String k:sites.keySet()){
   if(n++%2==0){gap(l,10);row=box(true);fill(l,row,-2);}else gap(row,10);
   LinearLayout tile=box(false);surface(tile,LIGHT,19);pad(tile,14,13);
   tile.addView(logo(k,36));gap(tile,9);tile.addView(text(label(k),16,WHITE,true));
   tile.addView(text(k.equals("youtube")||k.equals("netflix")?"Sincronización":k.equals("twitch")?"Canal compartido":"Enlace en el chat",11,MUTED,false));
   tile.setOnClickListener(v->{d.dismiss();choose(k);});weight(row,tile);
  }
  if(n%2==1)weight(row,new Space(this));
 }
 void participants(){
  LinearLayout l=box(false);Dialog d=sheet("Gente  ·  "+roster.length(),l);
  for(int i=0;i<roster.length();i++){
   JSONObject person=roster.optJSONObject(i);String uid=person.optString("id"),r=person.optString("role");
   String subtitle=r.equals("owner")?"Anfitrión":r.equals("moderator")?"Moderador":"Invitado";
   TextView t=action(person.optString("name")+"   ·   "+subtitle+(myId.equals(uid)?"   ·   Tú":""),LIGHT,()->{
    if(role.equals("owner")&&!myId.equals(uid))new AlertDialog.Builder(this).setTitle(person.optString("name")).setItems(new String[]{r.equals("moderator")?"Quitar control":"Dar control","Expulsar"},(a,p)->{
     if(p==0)send("type","role","targetId",uid,"role",r.equals("moderator")?"guest":"moderator");else send("type","kick","targetId",uid);d.dismiss();
    }).show();
   });fill(l,t,-2);gap(l,8);
  }
  if(role.equals("owner"))fill(l,action(locked?"Desbloquear sala":"Bloquear nuevas entradas",PURPLE,()->{send("type","lock","locked",!locked);d.dismiss();}),-2);
 }
 void settings(){
  String[] labels={"Filtrar anuncios conocidos","Usar vista iPad en plataformas"};
  new AlertDialog.Builder(this).setTitle("Ajustes de reproducción").setMultiChoiceItems(labels,new boolean[]{block,prefs.getBoolean("tablet",true)},(d,i,on)->{
   if(i==0)block=on;
   prefs.edit().putBoolean(i==0?"filter":"tablet",on).apply();
  }).setPositiveButton("Guardar",(d,i)->{if(web!=null){web.getSettings().setUserAgentString(prefs.getBoolean("tablet",true)?IPAD:WebSettings.getDefaultUserAgent(this));web.reload();}}).show();
 }
 void options(){
  String[] items={"Volver al vídeo de la sala","Recargar plataforma","Ajustes","Abrir en la app oficial o navegador","Cerrar mi reproductor","Salir de la sala","Iniciar sesión en Netflix"};
  new AlertDialog.Builder(this).setTitle(web==null?"ZyraxPlay":label(app)+" · "+Uri.parse(target).getHost()).setItems(items,(d,i)->{
   if(i==0){if(activity==null){toast("No hay un vídeo compartido");return;}solo=false;sharedKey="";send("type","sync");}
   if(i==1&&web!=null)web.reload();
   if(i==2)settings();
   if(i==3&&web!=null){Uri uri=Uri.parse(web.getUrl()==null?target:web.getUrl());if(valid(uri,app))try{startActivity(new Intent(Intent.ACTION_VIEW,uri));}catch(Exception e){toast("No hay una app compatible");}}
   if(i==4){pendingOpen=false;solo=true;destroyPlayer();emptyStage();caption.setText("Ver juntos");}
   if(i==5)confirmExit();
   if(i==6){
    if(!app.equals("netflix"))choose("netflix");
    if(web!=null&&app.equals("netflix"))web.loadUrl("https://www.netflix.com/login");
   }
  }).show();
 }
 boolean expanded;
 void resize(){
  if(room==null||room.getHeight()==0)return;
  int w=room.getWidth(),h=room.getHeight();
  int wanted=web==null?dp(215):Math.max((int)(w*.5625f),(int)(h*.46));
  int size=Math.max(0,Math.min(wanted,h-dp(245)));
  if(stage.getLayoutParams().height!=size){stage.getLayoutParams().height=size;stage.requestLayout();}
 }
 void expand(){
  if(full!=null){exitVideo();return;}
  if(web==null){catalog();return;}
  hideKeys();expanded=!expanded;
  if(expanded){
   room.removeView(stage);room.setVisibility(View.GONE);root.addView(stage,-1,-1);
   TextView close=action("↙",0x990a0a10,this::expand);
   FrameLayout.LayoutParams lp=new FrameLayout.LayoutParams(dp(48),dp(46),Gravity.TOP|Gravity.END);lp.setMargins(0,dp(6),dp(6),0);
   close.setTag("minimize");stage.addView(close,lp);
  }else{
   stage.removeView(stage.findViewWithTag("minimize"));root.removeView(stage);room.addView(stage,1,new LinearLayout.LayoutParams(-1,dp(225)));room.setVisibility(View.VISIBLE);resize();
  }
 }
 void emptyStage(){
  stage.removeAllViews();LinearLayout l=box(false);l.setGravity(Gravity.CENTER);
  GradientDrawable g=new GradientDrawable(GradientDrawable.Orientation.TR_BL,new int[]{0xff4c2877,0xff1c1532,0xff10101a});l.setBackground(g);
  l.addView(logo("icon",52));gap(l,7);l.addView(text("Elige qué ver juntos",21,WHITE,true));gap(l,12);l.addView(action("Explorar apps",PURPLE,this::catalog));stage.addView(l,-1,-1);resize();
 }
 void exitVideo(){
  if(full==null)return;
  root.removeView(full);full=null;getWindow().getDecorView().setSystemUiVisibility(0);
  WebChromeClient.CustomViewCallback c=callback;callback=null;if(c!=null)c.onCustomViewHidden();
 }
 void destroyPlayer(){
  exitVideo();if(expanded)expand();
  if(web!=null){WebView old=web;web=null;stage.removeView(old);old.stopLoading();old.setWebChromeClient(null);old.destroy();}
  getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);app="";target="";playing=false;
 }
 boolean valid(Uri u,String key){
  if(!sites.containsKey(key)||!"https".equals(u.getScheme())||u.getUserInfo()!=null||(u.getPort()!=-1&&u.getPort()!=443))return false;
  String h=u.getHost(),base=Uri.parse(sites.get(key)).getHost().replaceFirst("^www[.]","");
  return h!=null&&(h.equals(base)||h.endsWith("."+base))&&!u.toString().contains("\\");
 }
 static final String[] ads={"infoxnet.org","doubleclick.net","adnxs.com","popads.net","popcash.net","adsterra.com","propellerads.com","exoclick.com","clickadu.com","googleadservices.com","googlesyndication.com"};
 void launch(String key,String url,boolean own){
  if(!valid(Uri.parse(url),key))return;
  if(appsDialog!=null)appsDialog.dismiss();
  destroyPlayer();stage.removeAllViews();app=key;target=url;solo=own;
  caption.setText(own?"Ver juntos":"En sala");
  if(!key.equals("netflix"))pendingOpen=false;
  WebView player=web=new WebView(this);player.setBackgroundColor(Color.BLACK);
  WebSettings cfg=player.getSettings();cfg.setJavaScriptEnabled(true);cfg.setDomStorageEnabled(true);cfg.setAllowFileAccess(false);cfg.setAllowContentAccess(false);
  cfg.setMediaPlaybackRequiresUserGesture(false);cfg.setUseWideViewPort(true);cfg.setLoadWithOverviewMode(true);cfg.setBuiltInZoomControls(true);cfg.setDisplayZoomControls(false);
  cfg.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);cfg.setSupportMultipleWindows(true);cfg.setJavaScriptCanOpenWindowsAutomatically(false);
  if(prefs.getBoolean("tablet",true))cfg.setUserAgentString(IPAD);
  CookieManager.getInstance().setAcceptThirdPartyCookies(player,false);
  stage.addView(player,-1,-1);resize();
  LinearLayout splash=box(false);splash.setGravity(Gravity.CENTER);splash.setBackgroundColor(Color.BLACK);splash.setClickable(true);
  ImageView mark=logo(key,84);splash.addView(mark);gap(splash,14);
  ProgressBar progress=new ProgressBar(this,null,android.R.attr.progressBarStyleHorizontal);progress.setProgressTintList(android.content.res.ColorStateList.valueOf(key.equals("netflix")?0xffe50914:LILAC));
  splash.addView(progress,dp(120),dp(4));stage.addView(splash,-1,-1);
  mark.setAlpha(0f);mark.setScaleX(.7f);mark.setScaleY(.7f);mark.animate().alpha(1f).scaleX(1f).scaleY(1f).setDuration(460).start();
  long start=SystemClock.elapsedRealtime();
  Runnable show=()->{if(player==web&&splash.getParent()!=null)splash.animate().alpha(0).setDuration(200).withEndAction(()->{if(web==player)stage.removeView(splash);}).start();};
  ui.postDelayed(show,12000);
  player.setWebViewClient(new WebViewClient(){
   @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest req){
    Uri u=req.getUrl();if(!req.isForMainFrame())return !Arrays.asList("https","about","blob","data").contains(u.getScheme());
    if(valid(u,key))return false;
    if(req.hasGesture())toast("Enlace externo bloqueado");return true;
   }
   @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest req){
    String h=req.getUrl().getHost();
    if(block&&h!=null)for(String ad:ads)if(h.equals(ad)||h.endsWith("."+ad))return new WebResourceResponse("text/plain","UTF-8",new ByteArrayInputStream(new byte[0]));
    return null;
   }
   @Override public void onPageCommitVisible(WebView v,String current){
    if(v==web)ui.postDelayed(show,Math.max(0,650-SystemClock.elapsedRealtime()+start));
   }
   @Override public void onPageFinished(WebView v,String current){
    if(v!=web)return;
    if(!valid(Uri.parse(current),key)){v.stopLoading();toast("No se pudo abrir el enlace externo");return;}
    if(!solo&&key.equals("netflix")&&sharedKey.matches("netflix:[0-9]+")&&!host())
     caption.setText(sharedKey.equals("netflix:"+mediaId(key,current))?"En sala":"Unirme");
    ui.postDelayed(show,Math.max(0,650-SystemClock.elapsedRealtime()+start));
    if(prefs.getBoolean("tablet",true))v.evaluateJavascript("(()=>{let m=document.querySelector('meta[name=viewport]');if(!m){m=document.createElement('meta');m.name='viewport';document.head.append(m)}m.content='width=820,user-scalable=yes,maximum-scale=5'})()",null);
    if(block&&key.equals("pelisjuanita"))v.evaluateJavascript("(()=>{const clean=()=>{for(let el of document.querySelectorAll('dialog,[role=dialog],aside,div')){if(!/DataGuard VPN Master/i.test(el.textContent)||el.textContent.length>390)continue;if(['fixed','absolute'].includes(getComputedStyle(el).position))el.style.display='none'}};clean();setTimeout(clean,1500);setTimeout(clean,4500)})()",null);
   }
   @Override public void onReceivedError(WebView v,WebResourceRequest r,WebResourceError e){
    if(v==web&&r.isForMainFrame()){show.run();toast("No se pudo abrir "+label(key)+". Usa ••• para reintentar.");}
   }
  });
  player.setWebChromeClient(new WebChromeClient(){
   @Override public void onProgressChanged(WebView v,int n){progress.setProgress(n);}
   @Override public void onShowCustomView(View v,CustomViewCallback cb){
    if(player!=web||full!=null){cb.onCustomViewHidden();return;}
    full=v;callback=cb;root.addView(v,-1,-1);getWindow().getDecorView().setSystemUiVisibility(5894);
   }
   @Override public void onHideCustomView(){exitVideo();}
   @Override public void onPermissionRequest(PermissionRequest req){
    String[] types=req.getResources();
    if(player==web&&valid(req.getOrigin(),key)&&types.length==1&&PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID.equals(types[0])){
     new AlertDialog.Builder(Main.this).setTitle(req.getOrigin().getHost()).setMessage("¿Permitir el identificador de contenido protegido para reproducir vídeo?")
      .setPositiveButton("Permitir",(d,i)->{if(web==player)req.grant(types);else req.deny();}).setNegativeButton("Cancelar",(d,i)->req.deny()).setOnCancelListener(d->req.deny()).show();
    }else req.deny();
   }
  });
  player.loadUrl(url);
 }
 String mediaId(String k,String url){
  if(url==null)return "";
  Uri u=Uri.parse(url);if(!valid(u,k))return "";
  String path=u.getPath();if(path==null)return "";
  if(k.equals("youtube")){
   String v=u.getQueryParameter("v");
   if(v!=null&&v.matches("[a-zA-Z0-9_-]{11}"))return v;
   if(path.matches("/(shorts|live|embed)/[a-zA-Z0-9_-]{11}"))return u.getLastPathSegment();
  }
  if(k.equals("netflix")&&path.matches("/watch/[0-9]{1,16}"))return u.getLastPathSegment();
  if(k.equals("twitch")&&path.matches("/[A-Za-z0-9_]{3,25}/?"))return u.getLastPathSegment().toLowerCase(Locale.ROOT);
  return "";
 }
 String pending="";
 long pendingUntil;
 void publish(){
  if(web==null){catalog();return;}
  if(!solo&&app.equals("netflix")){
   if(activity!=null&&"netflix".equals(activity.optString("kind"))){
    String wanted=mediaId("netflix",activity.optString("title"));
    if(!wanted.isEmpty()&&!wanted.equals(mediaId("netflix",web.getUrl()))&&!host()){
     web.loadUrl("https://www.netflix.com/watch/"+wanted);refreshRoom();return;
    }
   }
   refreshRoom();toast("Netflix en la sala · Cada persona usa su cuenta");return;
  }
  String url=web.getUrl();if(url==null||!valid(Uri.parse(url),app))return;
  String id=mediaId(app,url);
  if(!Arrays.asList("netflix","youtube","twitch").contains(app)){
   Uri page=Uri.parse(url).buildUpon().clearQuery().fragment(null).build();
   new AlertDialog.Builder(this).setTitle("Enviar enlace al chat").setMessage(page+"\n\nCada persona controla su reproducción.").setPositiveButton("Enviar",(d,i)->send("type","chat","text",page.toString())).setNegativeButton("Cancelar",null).show();return;
  }
  if(!host()){toast("Solo el anfitrión o un moderador puede compartir.");return;}
  if(id.isEmpty() && app.equals("netflix")){
   new AlertDialog.Builder(this).setTitle("Abrir Netflix para todos").setMessage("Cada invitado usará su propia cuenta. El título se comparte automáticamente al reproducir.").setPositiveButton("Abrir",(d,i)->{
    if(wire!=null&&wire.openNetflix())toast("Invitación enviada");
   }).setNegativeButton("Cancelar",null).show();return;
  }
  if(id.isEmpty()){toast("Primero abre "+(app.equals("twitch")?"un canal":"un vídeo")+" en "+label(app));return;}
  WebView current=web;
  current.evaluateJavascript("(()=>{const v=document.querySelector('video');return v?[v.currentTime,!v.paused]:[0,true]})()",raw->{
   if(current!=web)return;
   double pos=0;boolean run=true;
   try{JSONArray a=new JSONArray(raw);pos=a.optDouble(0,0);run=a.optBoolean(1,true);}catch(Exception ignored){}
   pending=app+":"+id;pendingUntil=SystemClock.elapsedRealtime()+5000;
   if(!send("type","app","action","open","app",app,"video",id,"channel",id)){pending="";return;}
   if(app.equals("netflix")){
    wire.netflixTitle(id,pos,run);
   }else if(app.equals("youtube")){
    send("type","app","action","seek","position",pos);
    if(!run)send("type","app","action","pause");
   }
  });
 }
 boolean playing,apply;
 long lastReport;
 double clock(){
  return activity==null?0:activity.optDouble("position",0)+(activity.optBoolean("playing")?(SystemClock.elapsedRealtime()-received)/1000.0:0);
 }
 void sync(JSONObject next){
  activity=next;received=SystemClock.elapsedRealtime();
  if(next==null){if(!solo&&!sharedKey.isEmpty()){destroyPlayer();emptyStage();caption.setText("Ver juntos");}sharedKey="";return;}
  String k=next.optString("kind"),id,url;
  if(k.equals("youtube")){id=next.optString("videoId");if(!id.matches("[a-zA-Z0-9_-]{11}"))return;url="https://www.youtube.com/watch?v="+id;}
  else if(k.equals("twitch")){id=next.optString("channel");if(!id.matches("[a-z0-9_]{3,25}"))return;url="https://www.twitch.tv/"+id;}
  else if(k.equals("netflix")){id=mediaId(k,next.optString("title"));if(id.isEmpty()){
   if(!solo||app.equals("netflix")){
    if(!app.equals("netflix"))launch("netflix",sites.get("netflix"),false);
    solo=false;sharedKey="netflix:browse";caption.setText("En sala");
   }
   return;
  }url="https://www.netflix.com/watch/"+id;}
  else return;
  String key=k+":"+id;boolean publishing=key.equals(pending)&&received<pendingUntil;
  if(publishing){solo=false;pending="";toast("Compartiendo "+label(k));}
  if(k.equals("netflix")&&app.equals("netflix"))solo=false;
  if(solo&&!publishing){
   if(!key.equals(sharedKey))toast("Hay un vídeo en la sala. Usa ••• para unirte.");
   sharedKey=key;return;
  }
  if(!key.equals(sharedKey)||web==null){
   if(!app.equals(k)||web==null)launch(k,url,false);
   else if(!mediaId(k,web.getUrl()).equals(id)){
    // Keep a guest's sign-in form intact until they finish.
    if(!signingIn(web.getUrl())){target=url;web.loadUrl(url);}
    else toast("Termina de iniciar sesión y toca Unirme");
   }
   sharedKey=key;
  }
  caption.setText(k.equals("netflix")&&!id.equals(mediaId(k,web.getUrl()))?"Unirme":"En sala");
  apply=true;
 }
 boolean signingIn(String url){
  if(url==null||!app.equals("netflix"))return false;
  String path=Uri.parse(url).getPath();
  return path!=null&&path.matches("(?i).*/(login|signup|password|account|verify|profiles|memberhome)(/.*)?");
 }
 void toggle(){
  if(web==null){catalog();return;}
  if(!solo&&!host()&&!app.equals("twitch")&&!sharedKey.endsWith(":browse")){toast("Pide el control al anfitrión");return;}
  web.evaluateJavascript("(()=>{let v=document.querySelector('video');if(!v)return false;if(v.paused)v.play().catch(()=>{});else v.pause();return true})()",r->{if(!"true".equals(r))toast("Usa el reproductor del sitio");});
 }
 final Runnable ticker=new Runnable(){public void run(){
  if(wire==null)return;
  ui.postDelayed(this,850);
  if(!resumed||web==null)return;
  WebView w=web;
  w.evaluateJavascript("(()=>{const v=document.querySelector('video');if(!v||v.readyState<1||document.querySelector('.ad-showing'))return null;return [v.currentTime,!v.paused&&!v.ended]})()",raw->{
   if(w!=web||wire==null)return;
   try{
    if(raw==null||raw.equals("null")){play.setText("▶ Ⅱ");getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);return;}
    JSONArray a=new JSONArray(raw);double here=a.getDouble(0);playing=a.getBoolean(1);
    play.setText(playing?"Ⅱ":"▶");
    if(playing)getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    if(!solo&&activity!=null&&app.equals("netflix")&&"netflix".equals(activity.optString("kind"))&&wire.joined){
     String id=mediaId(app,w.getUrl());
     if(!id.isEmpty()&&!sharedKey.equals("netflix:"+id)&&role.equals("owner")&&playing
       &&(!pending.equals("netflix:"+id)||SystemClock.elapsedRealtime()>pendingUntil)){
      pending="netflix:"+id;pendingUntil=SystemClock.elapsedRealtime()+5000;
      if(!wire.netflixTitle(id,here,true))pending="";
      return;
     }
     if(sharedKey.equals("netflix:"+id))caption.setText("En sala");
    }
    if(solo||activity==null||app.equals("twitch")||sharedKey.endsWith(":browse")||!wire.joined||!sharedKey.equals(app+":"+mediaId(app,w.getUrl())))return;
    boolean run=activity.optBoolean("playing");double pos=clock(),delta=Math.abs(here-pos);
    if(apply||!host()){
     apply=false;
     if(delta>2.3||run!=playing)w.evaluateJavascript("(()=>{const v=document.querySelector('video');if(!v)return;"+(delta>2.3?"v.currentTime="+pos+";":"")+(run?"v.play().catch(()=>{})":"v.pause()")+"})()",null);
    }else if((run!=playing||delta>2.3)&&SystemClock.elapsedRealtime()-lastReport>1150){
     lastReport=SystemClock.elapsedRealtime();
     if(app.equals("netflix"))send("type","app","action","sync","position",here,"playing",playing);
     else{
      if(delta>2.3)send("type","app","action","seek","position",here);
      if(run!=playing)send("type","app","action",playing?"play":"pause");
     }
    }
   }catch(JSONException ignored){}
  });
 }};
 @Override public void onBackPressed(){
  if(full!=null)exitVideo();else if(expanded)expand();else if(web!=null&&web.canGoBack()){if(!app.equals("netflix"))solo=true;web.goBack();}
  else if(wire!=null)confirmExit();else super.onBackPressed();
 }
 @Override protected void onPause(){resumed=false;if(web!=null)web.onPause();super.onPause();}
 @Override protected void onResume(){
  super.onResume();resumed=true;
  if(web!=null)web.onResume();
  if(wire!=null){if(wire.joined){waitingSince=0;refreshRoom();}else if(wire.ws==null){waitingSince=SystemClock.elapsedRealtime();wire.connect();}}
 }
 @Override protected void onSaveInstanceState(Bundle state){super.onSaveInstanceState(state);state.putString("room",roomCode);}
 @Override protected void onDestroy(){epoch++;ui.removeCallbacksAndMessages(null);if(wire!=null)wire.close(false);destroyPlayer();super.onDestroy();}
}
