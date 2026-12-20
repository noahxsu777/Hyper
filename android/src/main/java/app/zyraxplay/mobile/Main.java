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
 static final Map<String,String> sites=Watch.sites;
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
  roomToken="";startingScreen=false;epoch++;ui.removeCallbacksAndMessages(null);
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
  waitingSince=SystemClock.elapsedRealtime();nextCheck=0;resetWatch();welcomeSeen=false;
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
  caption=action("En sala",CARD,this::publish);installDivider();weight(tools,caption);gap(tools,4);
  tools.addView(action("⛶",CARD,this::expand));gap(tools,4);tools.addView(action("•••",CARD,this::options));fill(room,tools,-2);
  LinearLayout tabs=box(true);pad(tabs,12,4);weight(tabs,text("Chat",18,WHITE,true));people=action("Gente",CARD,this::participants);tabs.addView(people);fill(room,tabs,-2);
  scroll=new ScrollView(this);feed=box(false);pad(feed,14,6);scroll.addView(feed);weight(room,scroll);
  LinearLayout input=box(true);pad(input,8,7);message=field("Escribe un mensaje","",400);message.setImeOptions(EditorInfo.IME_ACTION_SEND);
  message.setOnEditorActionListener((v,i,e)->{sendChat();return true;});
  weight(input,message);gap(input,6);input.addView(action("↑",PURPLE,this::sendChat));fill(room,input,-2);
  room.addOnLayoutChangeListener((v,a,b,c,d,e,f,g,h)->{if(v==room&&(d-b!=h-f||c-a!=g-e))resize();});
  wire=new RoomWire(RoomWire.HOST,key,nick,client,j->ui.post(()->{if(epoch==stamp)event(j);}));
  wire.connect();ui.postDelayed(ticker,900);ui.postDelayed(checkRoom,1000);
 }
 void sendChat(){
  String s=message.getText().toString().trim();
  if(!s.isEmpty() && send("type","chat","text",s))message.setText("");
 }
 boolean send(Object... fields){if(wire!=null&&wire.send(fields))return true;toast("Reconectando a la sala…");return false;}
 void confirmExit(){new AlertDialog.Builder(this).setTitle("¿Salir de la sala?").setMessage("Podrás volver con el código "+roomCode+".").setPositiveButton("Salir",(d,i)->home()).setNegativeButton("Cancelar",null).show();}
 boolean host(){return role.equals("owner");}
 long waitingSince,nextCheck;
 boolean welcomeSeen;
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
    if(welcomeSeen&&waitingSince>0&&now()-waitingSince<1800)oneWay=Math.min(350,(now()-waitingSince)/2);
    ui.removeCallbacks(commitActivity);waitingSince=0;nextCheck=SystemClock.elapsedRealtime()+15000;
    boolean first=!welcomeSeen;retries=0;role=j.optString("role");myId=j.optJSONObject("you").optString("id");prefs.edit().putString("last",roomCode).apply();
    if(!welcomeSeen){
     JSONArray history=j.optJSONArray("history");feed.removeAllViews();if(history!=null)for(int i=0;i<history.length();i++)chat(history.optJSONObject(i),false);
     bottom();welcomeSeen=true;
    }
    if(first&&web==null)emptyStage();
    JSONObject a=j.optJSONObject("activity");
    roomToken=j.optString("token");session(j.optJSONObject("session"));
    if(screenId.isEmpty()){sync(a);wakePlayer();}
   }
   roster=j.optJSONArray("viewers");locked=j.optBoolean("locked");
   control.setText(host()?"Apps":"Sala");
   people.setText("Gente  ·  "+roster.length());status.setText("● En línea  ·  "+(host()?"Anfitrión":"Invitado"));status.setTextColor(GREEN);
  }else if(type.equals("chat"))chat(j.optJSONObject("message"),true);
  else if(type.equals("role")){role=j.optString("role");updateScreenRole();control.setText(host()?"Apps":"Sala");}
  else if(type.equals("session"))session(j.optJSONObject("session"));
  else if(type.equals("activity")){
   if(!screenId.isEmpty())return;
   queued=j.optJSONObject("activity");ui.removeCallbacks(commitActivity);
   if(wire.nativeWatch)commitActivity.run();
   else ui.postDelayed(commitActivity,12);
  }
  else if(type.equals("app-denied")){resetWatch();caption.setText("Sin control");toast(j.optString("reason"));}
  else if(type.equals("disconnected")){
   waitingSince=0;welcomeSeen=false;
   status.setText("Reconectando…");status.setTextColor(LILAC);
   ui.postDelayed(()->{if(wire!=null&&wire.ws==null){waitingSince=SystemClock.elapsedRealtime();wire.connect();}},Math.min(6000,500<<Math.min(4,retries++)));
  }else if(Arrays.asList("no-room","denied","kicked","replaced").contains(type)){toast(j.optString("reason","La conexión a la sala terminó."));home();}
 }
 void bottom(){scroll.post(()->scroll.fullScroll(View.FOCUS_DOWN));}
 void chat(JSONObject m,boolean live){
  if(m==null)return;
  if("system".equals(m.optString("kind"))&&m.optString("text").matches(".* ha abierto Netflix( sincronizado)?"))return;
  String body=m.optString("text",m.optString("char","GIF")),who=m.optString("name");
  boolean mine=myId.equals(m.optString("viewerId","?"));
  long remain=m.optLong("at",System.currentTimeMillis())+43200000L-System.currentTimeMillis();
  if(remain<=0)return;
  LinearLayout item=box(false);pad(item,0,5);
  if(!who.isEmpty())item.addView(text(mine?"Tú":who,12,mine?GREEN:LILAC,true));
  TextView line=text(body,who.isEmpty()?13:16,who.isEmpty()?MUTED:WHITE,false);
  if(!who.isEmpty()){pad(line,12,8);surface(line,mine?0xff382961:CARD,15);}
  item.addView(line);
  if(host()&&body.startsWith("https://")){
   Uri u=Uri.parse(body);for(String k:sites.keySet())if(valid(u,k)){
    item.addView(action("Abrir "+label(k),LIGHT,()->{String p=Watch.route(k,body);if(p!=null)wire.select(k,p,0,false,activity==null);else choose(k);}));break;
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
  if(!host()){follow();return;}
  if(wire==null||!wire.joined){toast("Espera a que se reconecte la sala");return;}
  if(web!=null&&k.equals(app)&&sharedKey.equals(k+":")){web.loadUrl(sites.get(k));return;}
  if(!wire.select(k,"",0,false,activity==null||!"netflix".equals(activity.optString("kind")))){
   toast("No se pudo abrir para la sala");return;
  }
  solo=false;outgoing=k+":";sentAt=now();caption.setText("Abriendo…");
 }
 void catalog(){
  if(!screenId.isEmpty()){screenMenu();return;}
  if(!host()){follow();return;}
  LinearLayout l=box(false);Dialog d=sheet("Apps de la sala",l);appsDialog=d;d.setOnDismissListener(x->{if(appsDialog==d)appsDialog=null;});
  fill(l,text("Lo que elijas se abrirá en cada teléfono. Tú controlas el vídeo. El inicio de sesión es privado.",14,MUTED,false),-2);
  LinearLayout row=null;int n=0;
  for(String k:sites.keySet()){
   if(n++%2==0){gap(l,10);row=box(true);fill(l,row,-2);}else gap(row,10);
   LinearLayout tile=box(false);surface(tile,LIGHT,19);pad(tile,14,13);
   tile.addView(logo(k,36));gap(tile,9);tile.addView(text(label(k),16,WHITE,true));
   tile.addView(text("Abrir en la sala",11,MUTED,false));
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
    if(host()&&!myId.equals(uid))new AlertDialog.Builder(this).setTitle(person.optString("name")).setItems(new String[]{"Expulsar"},(a,p)->{
     send("type","kick","targetId",uid);d.dismiss();
    }).show();
   });fill(l,t,-2);gap(l,8);
  }
  if(role.equals("owner"))fill(l,action(locked?"Desbloquear sala":"Bloquear nuevas entradas",PURPLE,()->{send("type","lock","locked",!locked);d.dismiss();}),-2);
 }
 void settings(){
  boolean previousBlock=block,previousTablet=prefs.getBoolean("tablet",true);
  String[] labels={"Filtrar anuncios conocidos","Usar vista iPad en plataformas","Seguir desplazamiento del líder"};
  new AlertDialog.Builder(this).setTitle("Ajustes de reproducción").setMultiChoiceItems(labels,new boolean[]{block,prefs.getBoolean("tablet",true),follows()},(d,i,on)->{
   if(i==2){prefs.edit().putBoolean("followScroll",on).apply();appliedView=-1;if(on)receiveView();return;}
   if(i==0)block=on;
   prefs.edit().putBoolean(i==0?"filter":"tablet",on).apply();
  }).setPositiveButton("Guardar",(d,i)->{if(web!=null&&(previousBlock!=block||previousTablet!=prefs.getBoolean("tablet",true))){web.getSettings().setUserAgentString(prefs.getBoolean("tablet",true)?IPAD:WebSettings.getDefaultUserAgent(this));web.reload();}}).show();
 }
 void diagnostics(){
  String address=web==null?null:web.getUrl();
  if(address==null||!valid(Uri.parse(address),app)||privatePage(address)){toast("Abre una ficha pública para ver el diagnóstico");return;}
  Uri u=Uri.parse(address);
  StringBuilder pattern=new StringBuilder();
  for(String segment:u.getPathSegments()){
   pattern.append('/');
   if(segment.matches("(?i)(movie[s]?|serie[s]?|play|ver|watch|pelicula[s]?|episode|video|player|detail|index|inicio|show|tv|es|[a-zA-Z_]{1,20}[.]php)"))pattern.append(segment);
   else pattern.append(segment.matches("[0-9]+")?"{número}":"{texto}");
  }
  if(pattern.length()==0)pattern.append("/");
  StringJoiner params=new StringJoiner("&");
  for(String arg:u.getQueryParameterNames())if(arg.matches("[a-zA-Z_]{1,24}"))params.add(arg+"=…");
  if(params.length()>0)pattern.append('?').append(params);
  if(u.getFragment()!=null)pattern.append("#…");
  String report=label(app)+" · 3.5\n"+pattern+"\n"+(pagePath(address)==null?"Sin ruta reconocida":"Ruta reconocida")+" · "+caption.getText()+"\nMarcos de vídeo: "+(embeddedSupport?"activos":"no disponibles")+"\nDesplazamiento: "+(host()?(viewSent>0?"enviado":"en espera"):!follows()?"desactivado":appliedView>=0?"recibido":"en espera");
  new AlertDialog.Builder(this).setTitle("Diagnóstico de sincronización").setMessage(report)
   .setPositiveButton("Copiar",(d,i)->{
    ((android.content.ClipboardManager)getSystemService(CLIPBOARD_SERVICE)).setPrimaryClip(ClipData.newPlainText("ZyraxPlay",report));
    toast("Diagnóstico copiado");
   }).setNegativeButton("Cerrar",null).show();
 }
 String roomToken="",screenId="";
 boolean startingScreen,screenOwner;
 void askScreen(){
  if(!host()||wire==null||!wire.joined||roomToken.isEmpty()){toast("Espera a que se conecte el líder");return;}
  if(startingScreen)return;
  if(web==null||!sites.containsKey(app)){toast("Primero elige una plataforma");return;}
  String address=web.getUrl();
  String path=address==null?null:pagePath(address);
  String url=Watch.url(app,path==null?"":path);
  if(url==null)return;
  String note=path==null?"Se abrirá la portada de "+label(app)+". ":"Se abrirá la ficha pública en una sesión nueva. ";
  new AlertDialog.Builder(this).setTitle("¿Usar una sola pantalla?")
    .setMessage(note+"El líder controla el navegador y todos ven lo mismo. Consume minutos de Hyperbeam. No escribas contraseñas ni datos privados. Algunos servicios bloquean la reproducción remota.")
    .setPositiveButton("Compartir",(d,i)->screenRequest(url)).setNegativeButton("Cancelar",null).show();
 }
 void screenRequest(String url){
  if(startingScreen||wire==null||!wire.joined||!host()||roomToken.isEmpty())return;
  startingScreen=true;RoomWire active=wire;
  toast(url==null?"Cerrando pantalla…":"Preparando pantalla compartida…");
  wire.screen(roomToken,url,block,result->ui.post(()->{
   if(active!=wire)return;
   startingScreen=false;
   if(result.has("error")){toast(result.optString("error"));refreshRoom();return;}
   refreshRoom();
  }));
 }
 void screenMenu(){
  String[] items=host()?new String[]{"Reconectar pantalla","Tamaño del reproductor","Cerrar pantalla para todos","Salir de la sala"}:new String[]{"Reconectar pantalla","Tamaño del reproductor","Salir de la sala"};
  new AlertDialog.Builder(this).setTitle("Pantalla compartida").setItems(items,(d,i)->{
   if(i==0&&web!=null)showScreen(screenId,target);
   else if(i==1)sizePicker();
   else if(host()&&i==2)screenRequest(null);
   else confirmExit();
  }).show();
 }
 void updateScreenRole(){
  if(screenId.isEmpty()||web==null)return;
  screenOwner=host();
  web.evaluateJavascript("window.setOwner?.("+host()+")",null);
  caption.setText(host()?"Tú controlas":"En directo");
  play.setText(host()?"▶ Ⅱ":"En vivo");
 }
 void session(JSONObject info){
  if(info==null){
   if(!screenId.isEmpty()){
    destroyPlayer();emptyStage();play.setText("▶ Ⅱ");caption.setText("En sala");
   }
   return;
  }
  String id=info.optString("sessionId"),url=info.optString("embedUrl");
  if(id.isEmpty()||!RoomWire.safeScreen(url)){toast("Sesión de pantalla no válida");return;}
  if(id.equals(screenId)&&web!=null&&url.equals(target)){
   if(screenOwner!=host())updateScreenRole();
   return;
  }
  showScreen(id,url);
 }
 void showScreen(String id,String url){
  String html;
  try(Scanner scanner=new Scanner(getAssets().open("shared.html"),"UTF-8")){
   html=scanner.useDelimiter("\\A").next();
  }catch(IOException e){toast("No se pudo abrir la pantalla");return;}
  if(appsDialog!=null)appsDialog.dismiss();
  resetWatch();activity=null;sharedKey="";solo=false;
  destroyPlayer();stage.removeAllViews();
  screenId=id;target=url;app="shared";
  WebView display=web=new WebView(this);
  WebSettings s=display.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);
  s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setMediaPlaybackRequiresUserGesture(false);
  s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
  display.setWebViewClient(new WebViewClient(){
   @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest req){
    return req.isForMainFrame()||!"https".equals(req.getUrl().getScheme());
   }
   @Override public void onPageFinished(WebView v,String u){if(web==v)updateScreenRole();}
  });
  stage.addView(display,-1,-1);resize();updateScreenRole();
  getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
  display.loadDataWithBaseURL(RoomWire.HOST+"/",html.replace("__OWNER__",String.valueOf(host())).replace("__EMBED__",JSONObject.quote(url).replace("<","\\u003c")),"text/html","utf-8",null);
 }
 void options(){
  if(!screenId.isEmpty()){screenMenu();return;}
  String[] items={"Volver al vídeo de la sala","Recargar plataforma","Ajustes","Abrir en la app oficial o navegador",host()?"Cerrar para todos":"Cerrar mi reproductor","Salir de la sala","Iniciar sesión en Netflix","Tamaño del reproductor","Diagnóstico de sincronización",host()?"Pantalla compartida · Hyperbeam":"Solicitar pantalla compartida"};
  new AlertDialog.Builder(this).setTitle(web==null?"ZyraxPlay":label(app)+" · "+Uri.parse(target).getHost()).setItems(items,(d,i)->{
   if(i==0)follow();
   if(i==1&&web!=null)web.reload();
   if(i==2)settings();
   if(i==3&&web!=null){Uri uri=Uri.parse(web.getUrl()==null?target:web.getUrl());if(valid(uri,app))try{startActivity(new Intent(Intent.ACTION_VIEW,uri));}catch(Exception e){toast("No hay una app compatible");}}
   if(i==4){
    if(host()){send("type","app","action","close");}
    else{solo=true;destroyPlayer();emptyStage();caption.setText("Unirme");}
   }
   if(i==5)confirmExit();
   if(i==7)sizePicker();
   if(i==8)diagnostics();
   if(i==9){if(host())askScreen();else toast("Pide al líder que active Pantalla compartida en •••");}
   if(i==6){
    if(!app.equals("netflix")){toast("Primero abre Netflix en la sala");return;}
    if(web!=null&&app.equals("netflix"))web.loadUrl("https://www.netflix.com/login");
   }
  }).show();
 }
 boolean embeddedSupport;
 void enablePlayerFrames(WebView player){
  embeddedSupport=false;
  try{
   if(!androidx.webkit.WebViewFeature.isFeatureSupported(androidx.webkit.WebViewFeature.DOCUMENT_START_SCRIPT))return;
   String script;
   try(Scanner scanner=new Scanner(getAssets().open("player.js"),"UTF-8")){
    script=scanner.useDelimiter("\\A").next();
   }
   androidx.webkit.WebViewCompat.addDocumentStartJavaScript(player,script.replace("__ZP_CHANNEL__",UUID.randomUUID().toString()),Collections.singleton("*"));
   embeddedSupport=true;
  }catch(IOException|RuntimeException|LinkageError unavailable){embeddedSupport=false;}
 }
 boolean expanded;
 String splitKey(){
  return getResources().getConfiguration().orientation==android.content.res.Configuration.ORIENTATION_LANDSCAPE?"split.land":"split.portrait";
 }
 PlayerSplit range(){
  int usable=room.getHeight();
  for(int i=0;i<room.getChildCount();i++){
   View child=room.getChildAt(i);
   if(child!=stage&&child!=scroll)usable-=child.getMeasuredHeight();
  }
  return new PlayerSplit(usable,dp(118),dp(58));
 }
 void height(int px){
  if(stage.getParent()!=room||expanded)return;
  if(stage.getLayoutParams().height!=px){
   stage.getLayoutParams().height=px;
   stage.requestLayout();
  }
 }
 void resize(){
  if(room==null||expanded||room.getHeight()==0||stage.getParent()!=room)return;
  int preferred=web==null?dp(215):Math.max(Math.round(room.getWidth()*.5625f),Math.round(room.getHeight()*.46f));
  PlayerSplit limits=range();
  height(web==null?limits.clamp(preferred):limits.restore(prefs.getFloat(splitKey(),-1),preferred));
 }
 void sizePicker(){
  new AlertDialog.Builder(this).setTitle("Tamaño del reproductor").setItems(
   new String[]{"Más chat","Equilibrado","Más vídeo","Automático"},(dialog,index)->{
    float ratio=new float[]{0f,.5f,1f,-1f}[index];
    prefs.edit().putFloat(splitKey(),ratio).apply();resize();
   }).show();
 }
 void installDivider(){
  GradientDrawable grip=new GradientDrawable();
  grip.setCornerRadius(dp(2));grip.setColor(0xffa79fbc);
  grip.setBounds(0,0,dp(36),dp(3));
  caption.setCompoundDrawables(null,grip,null,null);
  caption.setCompoundDrawablePadding(dp(3));
  caption.setPadding(dp(5),dp(5),dp(5),dp(6));
  caption.setMinHeight(dp(46));
  caption.setSingleLine(true);caption.setEllipsize(TextUtils.TruncateAt.END);
  caption.setTooltipText("Arrastra para ajustar el vídeo y el chat");
  caption.setOnTouchListener(new View.OnTouchListener(){
   final int slop=ViewConfiguration.get(Main.this).getScaledTouchSlop();
   PlayerSplit.Drag drag;
   int startWidth,startHeight;
   boolean cancel;
   public boolean onTouch(View v,MotionEvent e){
    if(e.getActionMasked()==MotionEvent.ACTION_DOWN){
     if(web==null||expanded)return false;
     drag=new PlayerSplit.Drag(e.getRawY(),stage.getHeight(),slop);
     startWidth=room.getWidth();startHeight=room.getHeight();
     cancel=false;v.setPressed(true);v.getParent().requestDisallowInterceptTouchEvent(true);
     return true;
    }
    if(drag==null)return false;
    int action=e.getActionMasked();
    if(e.getPointerCount()!=1||action==MotionEvent.ACTION_CANCEL||startHeight!=room.getHeight()||startWidth!=room.getWidth()||web==null||expanded)cancel=true;
    PlayerSplit limits=range();
    int next=limits.clamp(drag.initial);
    if(!cancel&&(action==MotionEvent.ACTION_MOVE||action==MotionEvent.ACTION_UP)){
     boolean wasMoving=drag.moved;
     next=drag.height(e.getRawY(),limits);
     if(!wasMoving&&drag.moved){
      grip.setColor(WHITE);surface(v,0xff493677,16);
      v.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY);
     }
     if(drag.moved)height(next);
    }
    if(action==MotionEvent.ACTION_CANCEL||action==MotionEvent.ACTION_UP){
     boolean moved=drag.moved;
     drag=null;v.setPressed(false);v.getParent().requestDisallowInterceptTouchEvent(false);
     grip.setColor(0xffa79fbc);surface(v,CARD,16);
     if(cancel)resize();
     else if(!moved)v.performClick();
     else if(limits.high>limits.low)prefs.edit().putFloat(splitKey(),limits.ratio(next)).apply();
    }
    return true;
   }
  });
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
  l.addView(logo("icon",52));gap(l,7);l.addView(text(host()?"Elige qué ver juntos":"Esperando al líder",21,WHITE,true));gap(l,12);l.addView(action(host()?"Explorar apps":"Actualizar sala",PURPLE,this::catalog));stage.addView(l,-1,-1);resize();
 }
 void exitVideo(){
  if(full==null)return;
  root.removeView(full);full=null;getWindow().getDecorView().setSystemUiVisibility(0);
  WebChromeClient.CustomViewCallback c=callback;callback=null;if(c!=null)c.onCustomViewHidden();
 }
 void destroyPlayer(){
  screenId="";clearIntent();
  getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
  exitVideo();if(expanded)expand();
  stopSignals();loading=false;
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
  noVideoSince=now();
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
   @Override public void onPageStarted(WebView v,String current,Bitmap icon){
    if(v!=web)return;
    clearIntent();stopSignals();lastProbe=0;announcePage(v,current);
   }
   @Override public void doUpdateVisitedHistory(WebView v,String current,boolean reload){
    if(v!=web)return;
    announcePage(v,current);wakePlayer();
   }
   @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest req){
    Uri u=req.getUrl();if(!req.isForMainFrame())return !Arrays.asList("https","about","blob","data").contains(u.getScheme());
    if(valid(u,key)){
     String next=Watch.route(key,u.toString());
     if(!host()&&next!=null&&!sharedKey.equals(key+":"+next)&&req.hasGesture()){
      toast("El líder elige el contenido");return true;
     }
     return false;
    }
    if(req.hasGesture())toast("Enlace externo bloqueado");return true;
   }
   @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest req){
    String h=req.getUrl().getHost();
    if(block&&h!=null)for(String ad:ads)if(h.equals(ad)||h.endsWith("."+ad))return new WebResourceResponse("text/plain","UTF-8",new ByteArrayInputStream(new byte[0]));
    return null;
   }
   @Override public void onPageCommitVisible(WebView v,String current){
    if(v==web&&signalPort==null)installSignals(v,current);
    if(v==web)ui.postDelayed(show,Math.max(0,650-SystemClock.elapsedRealtime()+start));
   }
   @Override public void onPageFinished(WebView v,String current){
    if(v!=web)return;
    if(!valid(Uri.parse(current),key)){v.stopLoading();toast("No se pudo abrir el enlace externo");return;}
    ui.postDelayed(show,Math.max(0,650-SystemClock.elapsedRealtime()+start));
    if(signalPort==null)installSignals(v,current);
    announcePage(v,current);wakePlayer();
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
  enablePlayerFrames(player);
  player.loadUrl(url);
 }
 // Page code can only request a local resample. It cannot send a URL, code,
 // position or arbitrary action through this channel.
 WebMessagePort signalPort;
 String canonicalAddress="",canonicalPath="";
 long lastSignal,lastProbe,oneWay;
 boolean again;
 String viewportCode;
 int pendingView=-1,appliedView=-1;
 long viewSent;
 String viewKey="";
 boolean follows(){return prefs.getBoolean("followScroll",true);}
 boolean publicViewport(){
  if(web==null||wire==null||solo||!wire.joined||!resumed||!outgoing.isEmpty()||!sharedKey.startsWith(app+":"))return false;
  String url=web.getUrl();
  if(url==null||!valid(Uri.parse(url),app)||privatePage(url))return false;
  Uri u=Uri.parse(url);
  if(u.getPath()==null||u.getPath().matches("(?i).*/(cart|pago|pagos|perfil|registro|cuenta|checkout|security|payment|paymentmethod|recuperar|billing|password|oauth|settings|login|signin|signup|account|myaccount|profiles?|verify|auth|register|wallet|mensajes|messages|admin|paymentsettings)([./_-].*)?"))return false;
  String path=pagePath(url);
  return path==null?sharedKey.equals(app+":"):sharedKey.equals(app+":"+path);
 }
 final Runnable sendView=()->{
  int value=pendingView;pendingView=-1;
  if(value<0||!host()||!viewKey.equals(sharedKey)||!publicViewport())return;
  if(wire.scroll(app,sharedKey.substring(app.length()+1),value))viewSent=now();
 };
 void scrolled(String data){
  if(!host()||data.length()>15||!publicViewport())return;
  try{
   int n=Integer.parseInt(data.substring(5));
   if(n<0||n>=(1<<28))return;
   boolean scheduled=pendingView>=0;pendingView=n;viewKey=sharedKey;
   if(!scheduled)ui.postDelayed(sendView,Math.max(0,65-(now()-viewSent)));
  }catch(NumberFormatException ignored){}
 }
 void receiveView(){
  if(host()||!follows()||signalPort==null||activity==null)return;
  int n=Watch.viewport(activity);
  if(n<0||n==appliedView||!publicViewport())return;
  appliedView=n;
  web.evaluateJavascript("window.__zpView?.("+n+")",null);
 }
 void resetView(){
  ui.removeCallbacks(sendView);pendingView=-1;appliedView=-1;viewKey="";viewSent=0;
 }
 void stopSignals(){
  resetView();
  if(signalPort!=null){signalPort.close();signalPort=null;}
  canonicalAddress="";canonicalPath="";again=false;
 }
 static final String SIGNALS="(()=>{if(window.__zpHooks)return;window.__zpHooks=true;let port,last=0;window.addEventListener('zyrax-start',()=>port?.postMessage('start'));window.addEventListener('zyrax-scroll',e=>{if(port&&Number.isInteger(e.detail))port.postMessage('view:'+e.detail)});const wake=()=>{if(!port||performance.now()-last<16)return;last=performance.now();port.postMessage('sample')};window.addEventListener('message',e=>{if(e.data==='zyrax-watch'&&e.ports.length===1){port=e.ports[0];wake()}});for(const name of ['playing','pause','seeked','ended','loadedmetadata','durationchange'])document.addEventListener(name,wake,true);for(const name of ['popstate','hashchange','pageshow','zyrax-media'])window.addEventListener(name,wake);if(window.navigation)navigation.addEventListener('currententrychange',wake)})()";
 static final String CANONICAL="(()=>{for(const el of document.querySelectorAll('link[rel=canonical],meta[property=\"og:url\"],meta[name=\"twitter:url\"]')){try{const u=new URL(el.href||el.content,location.href);if(u.origin===location.origin&&u.href!==location.href)return u.href}catch(e){}}return null})()";
 void installSignals(WebView v,String address){
  if(v!=web||address==null||!valid(Uri.parse(address),app)||privatePage(address))return;
  stopSignals();
  if(viewportCode==null){
   try(Scanner sc=new Scanner(getAssets().open("viewport.js"),"UTF-8")){viewportCode=sc.useDelimiter("\\A").next();}
   catch(IOException ex){viewportCode="";}
  }
  v.evaluateJavascript(viewportCode+";"+SIGNALS,ignored->{
   if(v!=web||!address.equals(v.getUrl())||signalPort!=null)return;
   WebMessagePort[] ports=v.createWebMessageChannel();signalPort=ports[0];
   signalPort.setWebMessageCallback(new WebMessagePort.WebMessageCallback(){
    @Override public void onMessage(WebMessagePort port,WebMessage message){
     if(ports[0]!=signalPort||v!=web)return;
     String data=message.getData();
     if(data!=null&&data.startsWith("view:")){scrolled(data);return;}
     if("start".equals(data)&&host()&&!pendingIntent()&&!playing&&activity!=null&&!activity.optBoolean("playing")){requestPlayback(true,clock());return;}
     if(!"sample".equals(data)||now()-lastSignal<25)return;
     lastSignal=now();wakePlayer();
    }
   });
   receiveView();
   v.postWebMessage(new WebMessage("zyrax-watch",new WebMessagePort[]{ports[1]}),Uri.parse("https://"+Uri.parse(address).getHost()));
  });
 }
 final Runnable urgent=()->sample(false);
 void wakePlayer(){
  if(loading){again=true;return;}
  ui.removeCallbacks(urgent);ui.post(urgent);
 }
 void probeCanonical(WebView w,String address){
  if(!app.equals("pelisjuanita")||now()-lastProbe<1100)return;
  lastProbe=now();
  w.evaluateJavascript(CANONICAL,raw->{
   if(web!=w||!address.equals(w.getUrl())||raw==null)return;
   try{
    Object result=new JSONTokener(raw).nextValue();
    String p=result instanceof String?Watch.route(app,(String)result):null;
    if(!Objects.equals(p,canonicalPath)||!address.equals(canonicalAddress)){
     canonicalAddress=address;canonicalPath=p;wakePlayer();
    }
   }catch(JSONException ignored){}
  });
 }
 String pagePath(String address){
  String path=Watch.route(app,address);
  if(path==null&&address!=null&&address.equals(canonicalAddress)&&!TextUtils.isEmpty(canonicalPath))return canonicalPath;
  return path;
 }
 void announcePage(WebView v,String address){
  if(web!=v||wire==null||!wire.joined||!resumed||!host()||solo||activity==null||address==null||
      !valid(Uri.parse(address),app)||privatePage(address)||!sharedKey.startsWith(app+":"))return;
  String path=pagePath(address);
  if(path==null){
   Uri u=Uri.parse(address);
   if(!app.equals("pelisjuanita")||!"/movies/".equals(u.getPath())||u.getQuery()!=null||u.getFragment()!=null||sharedKey.endsWith(":"))return;
   path="";
  }
  String key=app+":"+path;
  if((key.equals(sharedKey)&&outgoing.isEmpty())||(key.equals(outgoing)&&now()-sentAt<900))return;
  if(!outgoing.isEmpty()&&!outgoing.startsWith(app+":")&&now()-sentAt<1800)return;
  if(!wire.select(app,path,0,false,false)){caption.setText("Ruta no admitida");return;}
  outgoing=key;sentAt=now();noVideoSince=now();lastReport=0;apply=false;
 }
 String outgoing="";
 long sentAt,noVideoSince,lastReport,lastStart;
 int startAttempts;
 boolean playing,apply,loading;
 JSONObject queued;
 final Runnable commitActivity=()->{sync(queued);wakePlayer();};
 long now(){return SystemClock.elapsedRealtime();}
 void resetWatch(){
  resetView();
  outgoing="";lastReport=0;apply=false;loading=false;queued=null;ui.removeCallbacks(commitActivity);
 }
 void follow(){
  if(activity==null){refreshRoom();toast("Esperando la selección del líder");return;}
  solo=false;sharedKey="";sync(activity);refreshRoom();
 }
 void publish(){
  if(!screenId.isEmpty()){screenMenu();return;}
  if(web==null){if(host())catalog();else follow();return;}
  if(host()&&"Compartir pantalla".contentEquals(caption.getText())){askScreen();return;}
  if(!host()){appliedView=-1;follow();return;}
  lastReport=0;outgoing="";sample(true);
 }
 double clock(){
  return activity==null?0:activity.optDouble("position",0)+(activity.optBoolean("playing")?(now()-received)/1000.0:0);
 }
 void sync(JSONObject next){
  if(next==null){
   if(!outgoing.isEmpty()&&now()-sentAt<1800)return;
   activity=null;sharedKey="";resetWatch();solo=false;
   if(web!=null){destroyPlayer();emptyStage();}caption.setText("En sala");return;
  }
  String[] route=Watch.read(next);if(route==null)return;
  String k=route[0],path=route[1],url=Watch.url(k,path);
  if(url==null)return;
  String key=k+":"+path;
  if(host()&&!outgoing.isEmpty()&&!key.equals(outgoing)&&now()-sentAt<1800)return;
  boolean sent=key.equals(outgoing),changed=!key.equals(sharedKey);
  if(sent||now()-sentAt>=1800)outgoing="";
  activity=next;received=now()-oneWay;
  if(solo&&web==null){caption.setText("Unirme");return;}
  if(changed||web==null){
   clearIntent();resetView();
   if(web==null||!app.equals(k)||(!sent&&!path.equals(pagePath(web.getUrl())))){
    if(web!=null&&app.equals(k)&&!path.isEmpty()&&privatePage(web.getUrl())){
     caption.setText("Unirme");return;
    }
    if(web!=null&&app.equals(k)&&!path.isEmpty()){
     target=url;web.loadUrl(url);noVideoSince=now();
    }else launch(k,url,false);
   }
   startAttempts=0;lastStart=0;sharedKey=key;caption.setText(host()?"Tú controlas":"Siguiendo");
   apply=!sent;
  }
  receiveView();
 }
 boolean privatePage(String url){
  if(url==null)return false;
  String p=Uri.parse(url).getPath();
  return p!=null&&p.matches("(?i).*/(login|signup|password|account|verify|profiles|oauth|signin|auth|checkout)(/.*)?");
 }
 long intentUntil;
 String intentPage="";
 boolean intentPlay,waitingMetadata;
 void clearIntent(){waitingMetadata=false;intentUntil=0;intentPage="";startAttempts=0;lastStart=0;}
 boolean pendingIntent(){return intentPage.equals(sharedKey)&&now()<intentUntil;}
 void requestPlayback(boolean run,double position){
  if(!host()||!publicViewport()||sharedKey.endsWith(":"))return;
  String path=sharedKey.substring(app.length()+1);
  if(!wire.updateTime(app,path,position,run)){toast("Reconectando");return;}
  intentPage=sharedKey;intentUntil=now()+12000;intentPlay=run;
  startAttempts=0;lastStart=now();lastReport=now();apply=false;
  caption.setText(run?"Iniciando…":"Pausando…");play.setText(run?"Ⅱ":"▶");
 }
 void toggle(){
  if(!screenId.isEmpty()){
   if(host())web.evaluateJavascript("window.toggleShared?.()",null);
   else toast("El líder controla la pantalla");
   return;
  }
  if(!host()){
   if(web!=null&&activity!=null&&activity.optBoolean("playing")&&!playing){
    startAttempts=0;lastStart=0;
    web.evaluateJavascript(VIDEO+"if(v)v.play().catch(()=>{});return !!v})()",r->{if(!"true".equals(r))toast("Toca ▶ sobre la película");wakePlayer();});
   }else toast("La reproducción la controla el líder");
   return;
  }
  if(web==null){catalog();return;}
  WebView w=web;String key=sharedKey;
  String run=pendingIntent()?String.valueOf(!intentPlay):"v?v.paused:"+String.valueOf(activity==null||!activity.optBoolean("playing"));
  w.evaluateJavascript(VIDEO+"const run="+run+";if(v){if(run)v.play().catch(()=>{});else v.pause()}return [run,v&&v.readyState?v.currentTime:null]})()",r->{
   if(web!=w||!key.equals(sharedKey))return;
   try{
    JSONArray result=new JSONArray(r);
    if(publicViewport()&&!sharedKey.endsWith(":"))requestPlayback(result.getBoolean(0),result.optDouble(1,clock()));
    else if(result.isNull(1))toast("Abre la ficha y toca el vídeo para empezar");
   }catch(Exception ignored){toast("El reproductor aún está cargando");}
   wakePlayer();
  });
 }
 // Choose the most visible video, including accessible same-origin frames.
 static final String VIDEO="(()=>{let v=window.__zpTransport?.()||null,best=0;function scan(doc){for(const x of doc.querySelectorAll('video')){let r=x.getBoundingClientRect(),a=Math.max(0,Math.min(r.right,doc.documentElement.clientWidth)-Math.max(0,r.left))*Math.max(0,Math.min(r.bottom,doc.documentElement.clientHeight)-Math.max(0,r.top));if(a>best&&(x.readyState>0||x.currentSrc||x.src||x.querySelector('source'))&&doc.defaultView.getComputedStyle(x).visibility!='hidden'){v=x;best=a}}for(const f of doc.querySelectorAll('iframe'))try{if(f.contentDocument)scan(f.contentDocument)}catch(e){}}if(!v)scan(document);if(document.querySelector('.ad-showing'))v=null;";
 final Runnable ticker=new Runnable(){public void run(){
  if(wire==null)return;
  ui.postDelayed(this,resumed&&web!=null?240:500);
  sample(false);
 }};
 void sample(boolean force){
  if(!resumed||web==null||wire==null||!wire.joined||solo||activity==null||loading)return;
  receiveView();
  WebView w=web;
  String address=w.getUrl();
  if(address==null||!valid(Uri.parse(address),app)||privatePage(address)){caption.setText("Acceso privado");return;}
  String path=pagePath(address);
  if(Watch.route(app,address)==null)probeCanonical(w,address);
  boolean leader=host();
  if(leader&&path!=null&&!sharedKey.equals(app+":"+path)){
   announcePage(w,address);return;
  }
  if(leader&&path==null&&!sharedKey.endsWith(":")&&activity.optBoolean("playing")&&now()-lastReport>2000&&outgoing.isEmpty()){
   // Freeze the last shared title when the leader returns to the catalogue.
   String previous=sharedKey.substring(sharedKey.indexOf(':')+1);
   lastReport=now();wire.select(app,previous,clock(),false,false);
  }
  if(!leader&&!sharedKey.equals(app+":"+path)&&path!=null){
   String expectedUrl=Watch.url(app,sharedKey.substring(sharedKey.indexOf(':')+1));
   if(expectedUrl!=null&&now()-noVideoSince>3200&&now()-lastReport>8000){
    lastReport=now();w.loadUrl(expectedUrl);
   }
   caption.setText("Unirme");return;
  }
  if(!leader&&!sharedKey.endsWith(":")&&path==null){
   if(now()-noVideoSince>3000)caption.setText("Unirme");return;
  }
  if(!outgoing.isEmpty()&&now()-sentAt<1800)return;
  String expected=sharedKey;
  loading=true;
  w.evaluateJavascript(VIDEO+"return v?[v.currentTime,!v.paused&&!v.ended,Number.isFinite(v.duration),v.readyState]:null})()",raw->{
   if(web!=w)return;
   loading=false;if(again){again=false;wakePlayer();}
   if(web!=w||wire==null||!wire.joined||!resumed||!expected.equals(sharedKey)||!address.equals(w.getUrl()))return;
   if(raw==null||"null".equals(raw)){
    if(pendingIntent()){caption.setText(now()+8000<intentUntil?"Iniciando…":"Toca el vídeo");return;}
    play.setText("▶ Ⅱ");getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    if(now()-noVideoSince>4500)caption.setText(host()&&path!=null?"Compartir pantalla":path==null?(sharedKey.endsWith(":")?"En sala":"Ruta no detectada"):!host()&&activity.optBoolean("playing")?"Toca ▶ en vídeo":"Solo página");
    if(force)toast("No hay un vídeo accesible en esta página");return;
   }
   try{
    JSONArray a=new JSONArray(raw);double here=a.getDouble(0);playing=a.getBoolean(1);boolean seek=a.getBoolean(2);int ready=a.getInt(3);
    play.setText(playing?"Ⅱ":"▶");
    if(playing)getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    if(path==null||!sharedKey.equals(app+":"+path)){caption.setText("Solo local");return;}
    boolean run=activity.optBoolean("playing");double pos=clock(),delta=Math.abs(here-pos);
    if(leader&&pendingIntent()){
     if(ready>0&&playing==intentPlay){
      clearIntent();lastReport=now();wire.updateTime(app,path,here,playing);
     }else{
      play.setText(intentPlay?"Ⅱ":"▶");
      if(now()-lastStart>1200&&startAttempts<4){
       lastStart=now();startAttempts++;
       w.evaluateJavascript(VIDEO+(intentPlay?"if(v&&v.paused)v.play().catch(()=>{});":"if(v)v.pause();")+"})()",null);
      }
      caption.setText(startAttempts>=3?"Toca el vídeo":"Conectando…");return;
     }
     return;
    }
    if(ready==0){
     waitingMetadata=true;
     if(!leader&&run){
      caption.setText("Iniciando…");
      if(now()-lastStart>1100){
       lastStart=now();startAttempts++;
       if(startAttempts<=6)w.evaluateJavascript(VIDEO+"if(v&&v.paused)v.play().catch(()=>{});})()",null);
      }
      if(startAttempts>=3)caption.setText("Toca ▶ en vídeo");
     }else {startAttempts=0;lastStart=0;caption.setText(leader?"Toca ▶ en vídeo":"Esperando");}
     return;
    }
    if(waitingMetadata||playing||!run){waitingMetadata=false;startAttempts=0;lastStart=0;}
    caption.setText(leader?"Tú controlas":seek?"Siguiendo":"En vivo");
    if(!leader&&run&&!playing&&startAttempts>=6){caption.setText("Toca el vídeo");return;}
    if(!leader&&run&&!playing&&now()-lastStart<850)return;
    if(!leader&&run&&!playing){lastStart=now();startAttempts++;}
    boolean adjust=seek&&delta>(run?0.42:0.10);
    if(!leader||apply){
     apply=false;
     if((adjust)||run!=playing){
      String script=VIDEO+"if(!v)return false;"+(adjust?"v.currentTime="+pos+";":"")+(run?"if(v.paused)v.play().catch(()=>{})":"v.pause()")+";return true})()";
      w.evaluateJavascript(script,null);
      if(run&&!playing)caption.setText("Toca el vídeo");
     }
    }else if(force||((run!=playing||(adjust))&&now()-lastReport>65)){
     lastReport=now();
     if(!wire.updateTime(app,path,here,playing))caption.setText("Reconectando");
    }
   }catch(JSONException e){caption.setText("Sin control");}
  });
 }
 @Override public void onBackPressed(){
  if(full!=null)exitVideo();else if(expanded)expand();else if(!screenId.isEmpty())screenMenu();else if(web!=null&&host()&&web.canGoBack()){web.goBack();}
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
