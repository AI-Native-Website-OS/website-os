package com.sinounion.controller;

import com.sinounion.common.Result;
import com.sinounion.service.PaperService;
import com.sinounion.util.ClientIpResolver;
import com.sinounion.util.IpLocationService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;

import javax.servlet.http.HttpServletRequest;
import javax.servlet.http.HttpServletResponse;
import javax.validation.Valid;
import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.security.Principal;

@RestController
@RequestMapping("/papers/{id}")
@RequiredArgsConstructor
public class PaperController {
    private final PaperService papers;
    private final ClientIpResolver ips;
    private final IpLocationService locations;

    @GetMapping
    public Result<Boolean> status(@PathVariable long id, Principal principal) {
        return Result.success(papers.status(principal.getName(), id));
    }

    @PostMapping
    public Result<Void> claim(@PathVariable long id, Principal principal, @Valid @RequestBody PaperService.Form form,
                              HttpServletRequest request) {
        String ip = ips.resolve(request);
        papers.claim(principal.getName(),id,form,ip,locations.lookupClient(ip));
        return Result.success();
    }

    @GetMapping("/file")
    public void read(@PathVariable long id, @RequestParam(defaultValue="false") boolean preview,
                     Principal principal, HttpServletResponse response) throws IOException {
        File file = papers.file(principal.getName(),id);
        response.setHeader("Cache-Control","private, no-store");
        response.setHeader("Content-Disposition","attachment");
        response.setContentType(MediaType.APPLICATION_OCTET_STREAM_VALUE);
        response.setContentLengthLong(file.length());
        Files.copy(file.toPath(),response.getOutputStream());
        response.flushBuffer();
        if (!preview) papers.downloaded(id);
    }
}
