<script setup>
import { GeovisMap } from '@rokid/geovis-map';

export default {
  data: {
    GeovisMap,
    longitude: 120.15405,
    latitude: 30.27303,
    zoom: 16,
    error: '',
  },
  onError(event) {
    this.setData({ error: event.detail.message });
  },
  zoomIn() {
    this.setData({ zoom: Math.min(18, this.data.zoom + 1), error: '' });
  },
  zoomOut() {
    this.setData({ zoom: Math.max(13, this.data.zoom - 1), error: '' });
  },
};
</script>

<page>
  <view class="page">
    <view class="header">
      <text class="title">Hangzhou Map</text>
      <text class="level">Zoom {{zoom}}</text>
    </view>
    <map
      class="map"
      provider="{{GeovisMap}}"
      enable-pan="{{true}}"
      longitude="{{longitude}}"
      latitude="{{latitude}}"
      zoom="{{zoom}}"
      binderror="onError"
    />
    <text class="error" ink:if="{{error}}">{{error}}</text>
    <view class="toolbar">
      <button class="zoom" bindtap="zoomOut" disabled="{{zoom <= 13}}">Zoom out</button>
      <button class="zoom" bindtap="zoomIn" disabled="{{zoom >= 18}}">Zoom in</button>
      <text class="source">Geovis Earth</text>
    </view>
  </view>
</page>

<style>
.page { padding: 12px; background-color: #000000; }
.header { flex-direction: row; justify-content: space-between; align-items: center; height: 36px; }
.title { color: #7bff99; font-size: 22px; font-weight: 700; }
.level, .source { color: #58ca71; font-size: 14px; }
.map { width: 100%; height: 275px; overflow: hidden; border-radius: 8px; background-color: #000000; }
.toolbar { flex-direction: row; align-items: center; margin-top: 8px; }
.zoom { margin-right: 8px; color: #7bff99; }
.source { margin-left: auto; }
.error { color: #7bff99; font-size: 14px; }
</style>
