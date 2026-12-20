package app.zyraxplay.mobile;
public class SplitCheck {
 public static void main(String[] args){
  PlayerSplit normal=new PlayerSplit(620,118,58);
  PlayerSplit.Drag drag=new PlayerSplit.Drag(430,360,8);
  assert drag.height(423,normal)==360&&!drag.moved;
  assert drag.height(350,normal)==280&&drag.moved;
  assert drag.height(490,normal)==420;
  assert drag.height(-20,normal)==118;
  assert drag.height(1000,normal)==562;
  assert normal.restore(-1,360)==360;
  float saved=normal.ratio(280);
  assert normal.restore(saved,400)==280;
  PlayerSplit keyboard=new PlayerSplit(240,118,58);
  assert keyboard.restore(saved,400)<=182;
  for(int total=0;total<3200;total+=7){
   PlayerSplit s=new PlayerSplit(total,118,58);
   for(int px=0;px<total;px+=13){
    int result=s.restore(s.ratio(px),px);
    assert result==s.clamp(px)&&result<=Math.max(0,total-58)&&result>=0;
   }
  }
  System.out.println("PASS drag up/down, touch threshold, limits, keyboard, saved ratios");
 }
}
