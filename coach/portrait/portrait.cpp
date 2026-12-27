// VietCut's local CPU evaluator for the fixed MediaPipe selfie segmentation
// landscape graph. All feature maps are HWC. See NOTICE.txt for provenance.
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <vector>
#ifdef _WIN32
#include <fcntl.h>
#include <io.h>
#endif
using std::vector;
struct Image{
 int h=0,w=0,c=0;
 vector<float> p;
 void size(int H,int W,int C){h=H;w=W;c=C;p.resize(h*w*c);}
 float *at(int y,int x){return p.data()+(y*w+x)*c;}
};
enum Op{Relu,Sigmoid,HardSwish};
static void unary(Image& y, Image& x, Op op){
 y.size(x.h,x.w,x.c);
 for(size_t i=0;i<x.p.size();i++){
   float f=x.p[i];
   y.p[i]=op==Relu?std::max(0.f,f):(op==Sigmoid?1.f/(1.f+std::exp(-f)):f*std::clamp(f+3,0.f,6.f)/6.f);
 }
}
static void combine(Image& y, Image& x, Image& b, bool mul){
 y.size(x.h,x.w,x.c);
 for(int i=0;i<x.h*x.w;i++){
  float* d=&y.p[i*x.c], *a=&x.p[i*x.c],*v=&b.p[b.w==1?0:i*x.c];
  for(int j=0;j<x.c;j++)d[j]=mul?a[j]*v[j]:a[j]+v[j];
 }
}
static void avg(Image& y,Image& x){
 y.size(1,1,x.c);std::fill(y.p.begin(),y.p.end(),0.f);
 for(int i=0;i<x.h*x.w;i++)for(int j=0;j<x.c;j++)y.p[j]+=x.p[i*x.c+j];
 for(auto &f:y.p)f/=x.h*x.w;
}
static void conv(Image& y,Image& x,const float* __restrict weights,const float* __restrict bias,int channels,int k,int stride,int padding,int grouped){
 y.size(x.h/stride,x.w/stride,channels);
 for(int i=0;i<y.h;i++)for(int j=0;j<y.w;j++){
  float* __restrict dst=y.at(i,j);
  std::copy(bias,bias+channels,dst);
  for(int ky=0;ky<k;ky++){
   int iy=i*stride+ky-padding;
   if(iy<0||iy>=x.h)continue;
   for(int kx=0;kx<k;kx++){
    int ix=j*stride+kx-padding;
    if(ix<0||ix>=x.w)continue;
    const float* __restrict v=x.at(iy,ix);
    if(grouped){
     auto w=weights+(ky*k+kx)*channels;
     for(int c=0;c<channels;c++)dst[c]+=v[c]*w[c];
    }else{
     auto w=weights+(ky*k+kx)*x.c*channels;
     for(int c=0;c<x.c;c++){
      float a=v[c];
      for(int o=0;o<channels;o++)dst[o]+=a*w[o];
      w+=channels;
     }
    }
   }
  }
 }
}
static void up(Image& y,Image& x){
 y.size(x.h*2,x.w*2,x.c);
 for(int i=0;i<y.h;i++)for(int j=0;j<y.w;j++){
  int y1=i/2,x1=j/2;
  int y2=std::clamp(y1+(i%2?1:-1),0,x.h-1),x2=std::clamp(x1+(j%2?1:-1),0,x.w-1);
  float *a=x.at(y1,x1),*b=x.at(y1,x2),*c=x.at(y2,x1),*d=x.at(y2,x2),*dst=y.at(i,j);
  for(int m=0;m<x.c;m++)dst[m]=(9*a[m]+3*b[m]+3*c[m]+d[m])/16;
 }
}
static void decode(Image& y,Image& x,const float* weights,const float* bias){
 y.size(x.h*2,x.w*2,1);
 for(int i=0;i<y.h;i++)for(int j=0;j<y.w;j++){
  float s=bias[0],*p=x.at(i/2,j/2);
  auto w=weights+((i%2)*2+j%2)*x.c;
  for(int c=0;c<x.c;c++)s+=w[c]*p[c];
  y.at(i,j)[0]=s;
 }
}
#include "network.inc"
int main(int argc,char**argv){
 #ifdef _WIN32
 _setmode(_fileno(stdin), _O_BINARY);_setmode(_fileno(stdout), _O_BINARY);
 #endif
 FILE *model=fopen("portrait.bin","rb");
 if(!model||fread(W,sizeof(float),N,model)!=N)return 2;
 fclose(model);
 Image input;input.size(144,256,3);
 // Optional hand edits are pinned to frame coordinates.
 unsigned char correction[144*256]={};
 if(argc>3 && fread(correction,1,sizeof(correction),stdin)!=sizeof(correction))return 6;
 unsigned char rgb[144*256*3],alpha[144*256];bool first=true;
 const float soft=argc>1?std::clamp(float(atof(argv[1])),0.02f,0.5f):.42f;
 const float threshold=argc>2?std::clamp(float(atof(argv[2])),.1f,.9f):.5f;
 while(fread(rgb,1,sizeof(rgb),stdin)==sizeof(rgb)){
  for(size_t i=0;i<sizeof(rgb);i++)input.p[i]=rgb[i]/255.f;
  auto &mask=run(input);
  if(mask.p.size()!=sizeof(alpha))return 4;
  for(size_t i=0;i<sizeof(alpha);i++){
   float v=std::clamp(.5f+(mask.p[i]-threshold)/soft*.5f,0.f,1.f);
   float a=255*v*v*(3-2*v);
   if(!first&&std::abs(a-alpha[i])<75)a=.76f*a+.24f*alpha[i];
   alpha[i]=correction[i]==1?0:correction[i]==2?255:(unsigned char)(a+.5f);
  }
  first=false;
  if(fwrite(alpha,1,sizeof(alpha),stdout)!=sizeof(alpha))return 5;
  fflush(stdout);
 }
 return first?3:0;
}
