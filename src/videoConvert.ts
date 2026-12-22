/**
 * 不支持直接录制 MP4 的浏览器（例如录出 WebM 的 Firefox / 部分安卓浏览器），
 * 由服务端 ffmpeg 统一转成 MP4。视频只上传到本服务，转换后临时文件自动清理。
 */
export function convertToMp4(blob: Blob, onProgress?: (ratio: number) => void): Promise<Blob> {
  const token = localStorage.getItem('resonance-auth-token');
  if (!token) return Promise.reject(new Error('请先登录后再生成视频'));

  return new Promise<Blob>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/video/to-mp4');
    xhr.setRequestHeader('Authorization', 'Bearer ' + token);
    xhr.responseType = 'blob';
    xhr.timeout = 240000;

    const form = new FormData();
    form.append('file', blob, 'resonance.webm');

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress?.(0.05 + 0.75 * (event.loaded / event.total));
      }
    };
    xhr.upload.onload = () => onProgress?.(0.85);

    xhr.onload = async () => {
      if (xhr.status >= 200 && xhr.status < 300 && xhr.response instanceof Blob) {
        onProgress?.(1);
        const out = xhr.response;
        if (out.type === 'video/mp4') {
          resolve(out);
        } else {
          resolve(new Blob([await out.arrayBuffer()], { type: 'video/mp4' }));
        }
        return;
      }
      let message = '视频转换失败，请稍后重试';
      try {
        const text = await (xhr.response instanceof Blob ? xhr.response.text() : Promise.resolve(''));
        const parsed = JSON.parse(text);
        if (parsed && typeof parsed.detail === 'string') message = parsed.detail;
      } catch {
        // 保留通用错误信息
      }
      reject(new Error(message));
    };
    xhr.onerror = () => reject(new Error('网络错误，请检查连接后重试'));
    xhr.ontimeout = () => reject(new Error('视频转换超时，请稍后重试'));
    xhr.onabort = () => reject(new Error('视频转换已取消'));
    xhr.send(form);
  });
}
