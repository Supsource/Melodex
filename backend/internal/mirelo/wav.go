package mirelo

import (
	"encoding/binary"
)

func wavDurationMS(data []byte) (int, bool) {
	if len(data) < 44 {
		return 0, false
	}
	if string(data[0:4]) != "RIFF" || string(data[8:12]) != "WAVE" {
		return 0, false
	}
	offset := 12
	var sampleRate uint32
	var channels uint16
	var bitsPerSample uint16
	var dataBytes uint32
	var haveFmt bool
	var haveData bool
	for offset+8 <= len(data) {
		chunkID := string(data[offset : offset+4])
		chunkSize := binary.LittleEndian.Uint32(data[offset+4 : offset+8])
		payload := offset + 8
		next := payload + int(chunkSize)
		if chunkID == "fmt " {
			if payload+16 > len(data) {
				return 0, false
			}
			channels = binary.LittleEndian.Uint16(data[payload+2 : payload+4])
			sampleRate = binary.LittleEndian.Uint32(data[payload+4 : payload+8])
			bitsPerSample = binary.LittleEndian.Uint16(data[payload+14 : payload+16])
			haveFmt = true
		}
		if chunkID == "data" {
			dataBytes = chunkSize
			haveData = true
		}
		if next <= offset {
			break
		}
		if chunkSize%2 == 1 {
			next++
		}
		offset = next
		if haveFmt && haveData {
			break
		}
	}
	if !haveFmt || !haveData || sampleRate == 0 || channels == 0 || bitsPerSample == 0 {
		return 0, false
	}
	bytesPerSec := float64(sampleRate) * float64(channels) * float64(bitsPerSample) / 8
	if bytesPerSec <= 0 {
		return 0, false
	}
	ms := int((float64(dataBytes) / bytesPerSec) * 1000)
	if ms < 1 {
		return 1, true
	}
	return ms, true
}

func encodePCMWav(pcm []byte, sampleRate, channels, bitsPerSample int) []byte {
	blockAlign := channels * bitsPerSample / 8
	byteRate := sampleRate * blockAlign
	dataLen := len(pcm)
	buf := make([]byte, 44+dataLen)
	copy(buf[0:4], "RIFF")
	binary.LittleEndian.PutUint32(buf[4:8], uint32(36+dataLen))
	copy(buf[8:12], "WAVE")
	copy(buf[12:16], "fmt ")
	binary.LittleEndian.PutUint32(buf[16:20], 16)
	binary.LittleEndian.PutUint16(buf[20:22], 1)
	binary.LittleEndian.PutUint16(buf[22:24], uint16(channels))
	binary.LittleEndian.PutUint32(buf[24:28], uint32(sampleRate))
	binary.LittleEndian.PutUint32(buf[28:32], uint32(byteRate))
	binary.LittleEndian.PutUint16(buf[32:34], uint16(blockAlign))
	binary.LittleEndian.PutUint16(buf[34:36], uint16(bitsPerSample))
	copy(buf[36:40], "data")
	binary.LittleEndian.PutUint32(buf[40:44], uint32(dataLen))
	copy(buf[44:], pcm)
	return buf
}

func silenceWAV(durationMS, sampleRate, channels int) []byte {
	if durationMS < 1 {
		durationMS = 1
	}
	n := sampleRate * channels * 2 * durationMS / 1000
	return encodePCMWav(make([]byte, n), sampleRate, channels, 16)
}
